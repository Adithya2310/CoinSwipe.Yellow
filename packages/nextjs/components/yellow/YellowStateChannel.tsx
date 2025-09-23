/**
 * Yellow State Channel Manager
 *
 * Manages state channel lifecycle, including creation, monitoring,
 * dispute resolution, and settlement optimization.
 */
import React, { useCallback, useEffect, useState } from "react";
import { useYellowSDK } from "./YellowSDKProvider";
import { toast } from "react-hot-toast";
import { formatUnits, parseUnits } from "viem";
import { useAccount } from "wagmi";

// State channel status types
export type ChannelStatus = "opening" | "open" | "closing" | "closed" | "disputed" | "settled";

export interface StateChannelInfo {
  id: string;
  counterparty: string;
  status: ChannelStatus;
  balance: {
    user: bigint;
    counterparty: bigint;
    locked: bigint;
  };
  nonce: number;
  lastUpdate: number;
  settleTimeout: number;
  disputeTimeout: number;
  createdAt: number;
  settledAt?: number;
}

export interface ChannelTransaction {
  id: string;
  channelId: string;
  type: "deposit" | "withdraw" | "swap" | "settlement";
  amount: bigint;
  tokenAddress?: string;
  timestamp: number;
  status: "pending" | "confirmed" | "failed";
  gasUsed?: bigint;
}

export interface SettlementStrategy {
  type: "time_based" | "volume_based" | "manual";
  threshold?: number; // Time in seconds or volume in wei
  enabled: boolean;
}

interface UseStateChannelManagerReturn {
  // Channel management
  channels: StateChannelInfo[];
  activeChannel: StateChannelInfo | null;
  isLoading: boolean;
  error: string | null;

  // Channel operations
  createChannel: (counterparty: string, initialDeposit?: bigint) => Promise<StateChannelInfo>;
  closeChannel: (channelId: string) => Promise<void>;
  settleChannel: (channelId: string) => Promise<void>;

  // Channel monitoring
  getChannelBalance: (channelId: string) => Promise<bigint>;
  getChannelTransactions: (channelId: string) => Promise<ChannelTransaction[]>;

  // Settlement management
  settlementStrategy: SettlementStrategy;
  updateSettlementStrategy: (strategy: SettlementStrategy) => void;

  // Dispute handling
  initiateDispute: (channelId: string, evidence: any) => Promise<void>;
  resolveDispute: (channelId: string, resolution: any) => Promise<void>;
}

export function useStateChannelManager(): UseStateChannelManagerReturn {
  const { address } = useAccount();
  const { sdk, isConnected, activeChannels } = useYellowSDK();

  // State
  const [channels, setChannels] = useState<StateChannelInfo[]>([]);
  const [activeChannel, setActiveChannel] = useState<StateChannelInfo | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settlementStrategy, setSettlementStrategy] = useState<SettlementStrategy>({
    type: "time_based",
    threshold: 3600, // 1 hour
    enabled: true,
  });

  // Convert SDK channels to our format
  useEffect(() => {
    const convertedChannels: StateChannelInfo[] = activeChannels.map(channel => ({
      id: channel.id,
      counterparty: channel.counterparty,
      status: channel.isOpen ? "open" : "closed",
      balance: {
        user: channel.balance,
        counterparty: 0n, // TODO: Get from SDK
        locked: 0n,
      },
      nonce: 0, // TODO: Get from SDK
      lastUpdate: Date.now(),
      settleTimeout: 86400, // 24 hours default
      disputeTimeout: 7200, // 2 hours default
      createdAt: Date.now() - 3600000, // Mock: 1 hour ago
    }));

    setChannels(convertedChannels);

    // Set active channel (first open channel)
    const active = convertedChannels.find(c => c.status === "open");
    setActiveChannel(active || null);
  }, [activeChannels]);

  const createChannel = useCallback(
    async (counterparty: string, initialDeposit?: bigint): Promise<StateChannelInfo> => {
      if (!isConnected || !sdk) {
        throw new Error("Yellow SDK not connected");
      }

      setIsLoading(true);
      setError(null);

      try {
        console.log("🟡 Creating state channel with:", counterparty);

        const channel = await sdk.createStateChannel(counterparty);

        const channelInfo: StateChannelInfo = {
          id: channel.id,
          counterparty: channel.counterparty,
          status: "open",
          balance: {
            user: initialDeposit || 0n,
            counterparty: 0n,
            locked: 0n,
          },
          nonce: 0,
          lastUpdate: Date.now(),
          settleTimeout: 86400,
          disputeTimeout: 7200,
          createdAt: Date.now(),
        };

        setChannels(prev => [...prev, channelInfo]);
        setActiveChannel(channelInfo);

        toast.success("State channel created successfully!");
        console.log("🟡 State channel created:", channelInfo);

        return channelInfo;
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Failed to create channel";
        setError(errorMessage);
        toast.error(`Failed to create channel: ${errorMessage}`);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [isConnected, sdk],
  );

  const closeChannel = useCallback(
    async (channelId: string): Promise<void> => {
      const channel = activeChannels.find(c => c.id === channelId);
      if (!channel) {
        throw new Error("Channel not found");
      }

      setIsLoading(true);
      setError(null);

      try {
        console.log("🟡 Closing state channel:", channelId);

        await channel.close();

        setChannels(prev => prev.map(c => (c.id === channelId ? { ...c, status: "closing" as ChannelStatus } : c)));

        // Simulate closing process
        setTimeout(() => {
          setChannels(prev => prev.map(c => (c.id === channelId ? { ...c, status: "closed" as ChannelStatus } : c)));

          if (activeChannel?.id === channelId) {
            setActiveChannel(null);
          }
        }, 2000);

        toast.success("Channel closing initiated");
        console.log("🟡 State channel closing:", channelId);
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Failed to close channel";
        setError(errorMessage);
        toast.error(`Failed to close channel: ${errorMessage}`);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [activeChannels, activeChannel],
  );

  const settleChannel = useCallback(
    async (channelId: string): Promise<void> => {
      const channel = activeChannels.find(c => c.id === channelId);
      if (!channel) {
        throw new Error("Channel not found");
      }

      setIsLoading(true);
      setError(null);

      try {
        console.log("🟡 Settling state channel:", channelId);

        await channel.settle();

        setChannels(prev =>
          prev.map(c =>
            c.id === channelId
              ? {
                  ...c,
                  status: "settled" as ChannelStatus,
                  settledAt: Date.now(),
                }
              : c,
          ),
        );

        toast.success("Channel settled successfully!");
        console.log("🟡 State channel settled:", channelId);
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Failed to settle channel";
        setError(errorMessage);
        toast.error(`Failed to settle channel: ${errorMessage}`);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [activeChannels],
  );

  const getChannelBalance = useCallback(
    async (channelId: string): Promise<bigint> => {
      const channelInfo = channels.find(c => c.id === channelId);
      if (!channelInfo) {
        throw new Error("Channel not found");
      }

      // TODO: Get actual balance from Yellow SDK
      return channelInfo.balance.user;
    },
    [channels],
  );

  const getChannelTransactions = useCallback(async (channelId: string): Promise<ChannelTransaction[]> => {
    // TODO: Implement actual transaction history from Yellow SDK
    // For now, return mock data
    return [
      {
        id: `tx_${Date.now()}`,
        channelId,
        type: "deposit",
        amount: parseUnits("0.1", 18),
        timestamp: Date.now() - 3600000,
        status: "confirmed",
      },
      {
        id: `tx_${Date.now() + 1}`,
        channelId,
        type: "swap",
        amount: parseUnits("0.05", 18),
        tokenAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        timestamp: Date.now() - 1800000,
        status: "confirmed",
      },
    ];
  }, []);

  const updateSettlementStrategy = useCallback((strategy: SettlementStrategy) => {
    setSettlementStrategy(strategy);
    toast.success("Settlement strategy updated");
    console.log("🟡 Settlement strategy updated:", strategy);
  }, []);

  const initiateDispute = useCallback(async (channelId: string, evidence: any): Promise<void> => {
    setIsLoading(true);
    setError(null);

    try {
      console.log("🟡 Initiating dispute for channel:", channelId, evidence);

      // TODO: Implement actual dispute initiation with Yellow SDK

      setChannels(prev => prev.map(c => (c.id === channelId ? { ...c, status: "disputed" as ChannelStatus } : c)));

      toast.success("Dispute initiated successfully");
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Failed to initiate dispute";
      setError(errorMessage);
      toast.error(`Failed to initiate dispute: ${errorMessage}`);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const resolveDispute = useCallback(async (channelId: string, resolution: any): Promise<void> => {
    setIsLoading(true);
    setError(null);

    try {
      console.log("🟡 Resolving dispute for channel:", channelId, resolution);

      // TODO: Implement actual dispute resolution with Yellow SDK

      setChannels(prev => prev.map(c => (c.id === channelId ? { ...c, status: "open" as ChannelStatus } : c)));

      toast.success("Dispute resolved successfully");
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Failed to resolve dispute";
      setError(errorMessage);
      toast.error(`Failed to resolve dispute: ${errorMessage}`);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Auto-settlement based on strategy
  useEffect(() => {
    if (!settlementStrategy.enabled) return;

    const checkSettlement = () => {
      channels.forEach(channel => {
        if (channel.status !== "open") return;

        const shouldSettle = (() => {
          switch (settlementStrategy.type) {
            case "time_based":
              return Date.now() - channel.lastUpdate > (settlementStrategy.threshold || 3600) * 1000;
            case "volume_based":
              // TODO: Implement volume-based settlement
              return false;
            case "manual":
              return false;
            default:
              return false;
          }
        })();

        if (shouldSettle) {
          console.log("🟡 Auto-settling channel:", channel.id);
          settleChannel(channel.id).catch(console.error);
        }
      });
    };

    const interval = setInterval(checkSettlement, 60000); // Check every minute
    return () => clearInterval(interval);
  }, [channels, settlementStrategy, settleChannel]);

  return {
    channels,
    activeChannel,
    isLoading,
    error,

    createChannel,
    closeChannel,
    settleChannel,

    getChannelBalance,
    getChannelTransactions,

    settlementStrategy,
    updateSettlementStrategy,

    initiateDispute,
    resolveDispute,
  };
}

/**
 * Component for displaying state channel information
 */
interface StateChannelCardProps {
  channel: StateChannelInfo;
  onClose?: (channelId: string) => void;
  onSettle?: (channelId: string) => void;
  onDispute?: (channelId: string) => void;
}

export function StateChannelCard({ channel, onClose, onSettle, onDispute }: StateChannelCardProps) {
  const getStatusColor = (status: ChannelStatus) => {
    switch (status) {
      case "open":
        return "text-green-600 bg-green-100";
      case "opening":
        return "text-yellow-600 bg-yellow-100";
      case "closing":
        return "text-orange-600 bg-orange-100";
      case "closed":
        return "text-gray-600 bg-gray-100";
      case "disputed":
        return "text-red-600 bg-red-100";
      case "settled":
        return "text-blue-600 bg-blue-100";
      default:
        return "text-gray-600 bg-gray-100";
    }
  };

  const formatAddress = (address: string) => {
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold text-gray-900">Channel {channel.id.slice(0, 8)}...</h3>
        <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(channel.status)}`}>
          {channel.status.toUpperCase()}
        </span>
      </div>

      <div className="space-y-2 text-sm text-gray-600">
        <div>
          <span className="font-medium">Counterparty:</span> {formatAddress(channel.counterparty)}
        </div>
        <div>
          <span className="font-medium">Balance:</span> {formatUnits(channel.balance.user, 18)} ETH
        </div>
        <div>
          <span className="font-medium">Created:</span> {new Date(channel.createdAt).toLocaleString()}
        </div>
        {channel.settledAt && (
          <div>
            <span className="font-medium">Settled:</span> {new Date(channel.settledAt).toLocaleString()}
          </div>
        )}
      </div>

      {channel.status === "open" && (
        <div className="flex gap-2 mt-4">
          {onSettle && (
            <button
              onClick={() => onSettle(channel.id)}
              className="px-3 py-1 bg-blue-500 text-white text-sm rounded hover:bg-blue-600"
            >
              Settle
            </button>
          )}
          {onClose && (
            <button
              onClick={() => onClose(channel.id)}
              className="px-3 py-1 bg-red-500 text-white text-sm rounded hover:bg-red-600"
            >
              Close
            </button>
          )}
          {onDispute && (
            <button
              onClick={() => onDispute(channel.id)}
              className="px-3 py-1 bg-yellow-500 text-white text-sm rounded hover:bg-yellow-600"
            >
              Dispute
            </button>
          )}
        </div>
      )}
    </div>
  );
}
