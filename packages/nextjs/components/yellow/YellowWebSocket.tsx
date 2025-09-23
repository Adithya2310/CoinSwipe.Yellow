/**
 * Yellow WebSocket Manager
 *
 * Manages real-time communication with Yellow Network nodes,
 * providing live price feeds, transaction updates, and system status.
 */
import React, { ReactNode, createContext, useCallback, useContext, useEffect, useState } from "react";
import { useAccount } from "wagmi";

// WebSocket connection states
type ConnectionState = "disconnected" | "connecting" | "connected" | "error" | "reconnecting";

// Message types from Yellow Network
interface YellowMessage {
  type: "price_update" | "transaction_update" | "balance_update" | "system_status" | "error";
  timestamp: number;
  data: any;
}

interface PriceUpdate {
  tokenAddress: string;
  price: number;
  priceChange24h: number;
  volume24h: number;
  liquidity: number;
}

interface TransactionUpdate {
  transactionId: string;
  status: "pending" | "confirmed" | "failed";
  hash?: string;
  blockNumber?: number;
}

interface BalanceUpdate {
  tokenAddress?: string; // undefined for ETH
  balance: string; // Balance in wei as string
  timestamp: number;
}

interface SystemStatus {
  nodeId: string;
  status: "healthy" | "degraded" | "offline";
  latency: number;
  blockHeight: number;
}

interface YellowWebSocketContext {
  // Connection state
  connectionState: ConnectionState;
  isConnected: boolean;
  lastError: string | null;

  // Connection management
  connect: () => void;
  disconnect: () => void;
  reconnect: () => void;

  // Subscriptions
  subscribeToPrices: (tokenAddresses: string[], callback: (update: PriceUpdate) => void) => () => void;
  subscribeToTransactions: (callback: (update: TransactionUpdate) => void) => () => void;
  subscribeToBalances: (callback: (update: BalanceUpdate) => void) => () => void;
  subscribeToSystemStatus: (callback: (status: SystemStatus) => void) => () => void;

  // Data
  latestPrices: Map<string, PriceUpdate>;
  systemStatus: SystemStatus | null;
}

const YellowWebSocketContext = createContext<YellowWebSocketContext | undefined>(undefined);

interface YellowWebSocketProviderProps {
  children: ReactNode;
}

export function YellowWebSocketProvider({ children }: YellowWebSocketProviderProps) {
  const { address, isConnected: walletConnected } = useAccount();
  const [isMounted, setIsMounted] = useState(false);

  // State
  const [ws, setWs] = useState<WebSocket | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected");
  const [lastError, setLastError] = useState<string | null>(null);
  const [latestPrices, setLatestPrices] = useState<Map<string, PriceUpdate>>(new Map());
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);

  // Subscriptions
  const [priceSubscriptions, setPriceSubscriptions] = useState<Map<string, (update: PriceUpdate) => void>>(new Map());
  const [transactionSubscriptions, setTransactionSubscriptions] = useState<Set<(update: TransactionUpdate) => void>>(
    new Set(),
  );
  const [balanceSubscriptions, setBalanceSubscriptions] = useState<Set<(update: BalanceUpdate) => void>>(new Set());
  const [statusSubscriptions, setStatusSubscriptions] = useState<Set<(status: SystemStatus) => void>>(new Set());

  const yellowNodeUrl = process.env.NEXT_PUBLIC_YELLOW_NODE_URL || "wss://testnet.yellow.org";

  // Handle SSR
  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Connection management
  const connect = useCallback(() => {
    if (!isMounted || typeof window === "undefined") {
      return;
    }

    if (ws?.readyState === WebSocket.OPEN) {
      console.log("🟡 WebSocket already connected");
      return;
    }

    if (connectionState === "connecting") {
      console.log("🟡 WebSocket connection already in progress");
      return;
    }

    console.log("🟡 Connecting to Yellow Network WebSocket:", yellowNodeUrl);
    setConnectionState("connecting");
    setLastError(null);

    try {
      const websocket = new WebSocket(yellowNodeUrl);

      websocket.onopen = () => {
        console.log("🟡 Connected to Yellow Network WebSocket");
        setConnectionState("connected");
        setLastError(null);

        // Send authentication if wallet is connected
        if (walletConnected && address) {
          websocket.send(
            JSON.stringify({
              type: "auth",
              address: address,
              timestamp: Date.now(),
            }),
          );
        }
      };

      websocket.onmessage = event => {
        try {
          const message: YellowMessage = JSON.parse(event.data);
          handleMessage(message);
        } catch (error) {
          console.error("🔴 Failed to parse WebSocket message:", error);
        }
      };

      websocket.onclose = event => {
        console.log("🟡 WebSocket connection closed:", event.code, event.reason);
        setConnectionState("disconnected");
        setWs(null);

        // Auto-reconnect if it wasn't a manual disconnect
        if (event.code !== 1000 && walletConnected) {
          setTimeout(() => {
            setConnectionState("reconnecting");
            connect();
          }, 3000);
        }
      };

      websocket.onerror = error => {
        console.error("🔴 WebSocket error:", error);
        setLastError("WebSocket connection error");
        setConnectionState("error");
      };

      setWs(websocket);
    } catch (error) {
      console.error("🔴 Failed to create WebSocket connection:", error);
      setLastError(error instanceof Error ? error.message : "Failed to connect");
      setConnectionState("error");
    }
  }, [isMounted, yellowNodeUrl, walletConnected, address, ws, connectionState]);

  const disconnect = useCallback(() => {
    if (ws) {
      console.log("🟡 Disconnecting from Yellow Network WebSocket");
      ws.close(1000, "Manual disconnect");
      setWs(null);
    }
    setConnectionState("disconnected");
  }, [ws]);

  const reconnect = useCallback(() => {
    disconnect();
    setTimeout(connect, 1000);
  }, [disconnect, connect]);

  // Message handling
  const handleMessage = useCallback(
    (message: YellowMessage) => {
      console.log("🟡 Received message:", message.type);

      switch (message.type) {
        case "price_update":
          const priceUpdate = message.data as PriceUpdate;
          setLatestPrices(prev => new Map(prev.set(priceUpdate.tokenAddress, priceUpdate)));

          // Notify subscribers
          priceSubscriptions.forEach((callback, key) => {
            if (key === "all" || key === priceUpdate.tokenAddress) {
              callback(priceUpdate);
            }
          });
          break;

        case "transaction_update":
          const txUpdate = message.data as TransactionUpdate;
          transactionSubscriptions.forEach(callback => callback(txUpdate));
          break;

        case "balance_update":
          const balanceUpdate = message.data as BalanceUpdate;
          balanceSubscriptions.forEach(callback => callback(balanceUpdate));
          break;

        case "system_status":
          const status = message.data as SystemStatus;
          setSystemStatus(status);
          statusSubscriptions.forEach(callback => callback(status));
          break;

        case "error":
          console.error("🔴 Yellow Network error:", message.data);
          setLastError(message.data.message || "Unknown error");
          break;

        default:
          console.log("🟡 Unknown message type:", message.type);
      }
    },
    [priceSubscriptions, transactionSubscriptions, balanceSubscriptions, statusSubscriptions],
  );

  // Subscription functions
  const subscribeToPrices = useCallback(
    (tokenAddresses: string[], callback: (update: PriceUpdate) => void) => {
      const subscriptionKey = tokenAddresses.length === 0 ? "all" : tokenAddresses.join(",");

      setPriceSubscriptions(prev => new Map(prev.set(subscriptionKey, callback)));

      // Send subscription request to server
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: "subscribe_prices",
            tokens: tokenAddresses,
            timestamp: Date.now(),
          }),
        );
      }

      // Return unsubscribe function
      return () => {
        setPriceSubscriptions(prev => {
          const newMap = new Map(prev);
          newMap.delete(subscriptionKey);
          return newMap;
        });

        if (ws?.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: "unsubscribe_prices",
              tokens: tokenAddresses,
              timestamp: Date.now(),
            }),
          );
        }
      };
    },
    [ws],
  );

  const subscribeToTransactions = useCallback(
    (callback: (update: TransactionUpdate) => void) => {
      setTransactionSubscriptions(prev => new Set(prev.add(callback)));

      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: "subscribe_transactions",
            timestamp: Date.now(),
          }),
        );
      }

      return () => {
        setTransactionSubscriptions(prev => {
          const newSet = new Set(prev);
          newSet.delete(callback);
          return newSet;
        });
      };
    },
    [ws],
  );

  const subscribeToBalances = useCallback(
    (callback: (update: BalanceUpdate) => void) => {
      setBalanceSubscriptions(prev => new Set(prev.add(callback)));

      if (ws?.readyState === WebSocket.OPEN && address) {
        ws.send(
          JSON.stringify({
            type: "subscribe_balances",
            address: address,
            timestamp: Date.now(),
          }),
        );
      }

      return () => {
        setBalanceSubscriptions(prev => {
          const newSet = new Set(prev);
          newSet.delete(callback);
          return newSet;
        });
      };
    },
    [ws, address],
  );

  const subscribeToSystemStatus = useCallback(
    (callback: (status: SystemStatus) => void) => {
      setStatusSubscriptions(prev => new Set(prev.add(callback)));

      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: "subscribe_status",
            timestamp: Date.now(),
          }),
        );
      }

      return () => {
        setStatusSubscriptions(prev => {
          const newSet = new Set(prev);
          newSet.delete(callback);
          return newSet;
        });
      };
    },
    [ws],
  );

  // Auto-connect when wallet connects
  useEffect(() => {
    if (!isMounted) return;

    if (walletConnected && address && connectionState === "disconnected") {
      connect();
    } else if (!walletConnected && connectionState !== "disconnected") {
      disconnect();
    }
  }, [isMounted, walletConnected, address, connectionState, connect, disconnect]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (ws) {
        ws.close(1000, "Component unmounting");
      }
    };
  }, [ws]);

  const contextValue: YellowWebSocketContext = {
    connectionState,
    isConnected: connectionState === "connected",
    lastError,

    connect,
    disconnect,
    reconnect,

    subscribeToPrices,
    subscribeToTransactions,
    subscribeToBalances,
    subscribeToSystemStatus,

    latestPrices,
    systemStatus,
  };

  return <YellowWebSocketContext.Provider value={contextValue}>{children}</YellowWebSocketContext.Provider>;
}

export function useYellowWebSocket() {
  const context = useContext(YellowWebSocketContext);
  if (context === undefined) {
    throw new Error("useYellowWebSocket must be used within a YellowWebSocketProvider");
  }
  return context;
}

// Convenience hooks
export function useYellowPrices(tokenAddresses: string[] = []) {
  const { subscribeToPrices, latestPrices, isConnected } = useYellowWebSocket();
  const [prices, setPrices] = useState<Map<string, PriceUpdate>>(new Map());

  useEffect(() => {
    if (!isConnected) return;

    const unsubscribe = subscribeToPrices(tokenAddresses, update => {
      setPrices(prev => new Map(prev.set(update.tokenAddress, update)));
    });

    return unsubscribe;
  }, [tokenAddresses.join(","), isConnected, subscribeToPrices]);

  return {
    prices: tokenAddresses.length === 0 ? latestPrices : prices,
    isConnected,
  };
}

export function useYellowTransactionUpdates() {
  const { subscribeToTransactions, isConnected } = useYellowWebSocket();
  const [transactions, setTransactions] = useState<TransactionUpdate[]>([]);

  useEffect(() => {
    if (!isConnected) return;

    const unsubscribe = subscribeToTransactions(update => {
      setTransactions(prev => [update, ...prev.slice(0, 9)]); // Keep last 10
    });

    return unsubscribe;
  }, [isConnected, subscribeToTransactions]);

  return {
    transactions,
    isConnected,
  };
}

/**
 * Component for displaying WebSocket connection status
 */
export function YellowConnectionStatus() {
  const { connectionState, lastError, systemStatus, reconnect } = useYellowWebSocket();

  const getStatusColor = (state: ConnectionState) => {
    switch (state) {
      case "connected":
        return "text-green-600";
      case "connecting":
      case "reconnecting":
        return "text-yellow-600";
      case "error":
        return "text-red-600";
      default:
        return "text-gray-600";
    }
  };

  const getStatusIcon = (state: ConnectionState) => {
    switch (state) {
      case "connected":
        return "🟢";
      case "connecting":
        return "🟡";
      case "reconnecting":
        return "🔄";
      case "error":
        return "🔴";
      default:
        return "⚪";
    }
  };

  return (
    <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span>{getStatusIcon(connectionState)}</span>
          <span className={`font-medium ${getStatusColor(connectionState)}`}>
            Yellow Network: {connectionState.toUpperCase()}
          </span>
        </div>

        {connectionState === "error" && (
          <button onClick={reconnect} className="text-sm bg-blue-500 text-white px-2 py-1 rounded hover:bg-blue-600">
            Retry
          </button>
        )}
      </div>

      {lastError && <div className="text-sm text-red-600 mt-1">Error: {lastError}</div>}

      {systemStatus && (
        <div className="text-xs text-gray-600 mt-2">
          Node: {systemStatus.nodeId} | Latency: {systemStatus.latency}ms | Block: {systemStatus.blockHeight}
        </div>
      )}
    </div>
  );
}
