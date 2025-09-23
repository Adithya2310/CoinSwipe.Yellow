/**
 * Yellow Settlement Manager
 *
 * Handles on-chain settlement of state channels, including batch settlements,
 * gas optimization, and dispute resolution finalization.
 */
import React, { useCallback, useEffect, useState } from "react";
import { useStateChannelManager } from "./YellowStateChannel";
import { toast } from "react-hot-toast";
import { formatUnits, parseEther } from "viem";
import { useAccount, useWriteContract } from "wagmi";

export interface SettlementTransaction {
  id: string;
  channelIds: string[];
  type: "single" | "batch";
  status: "pending" | "confirmed" | "failed";
  transactionHash?: string;
  gasUsed?: bigint;
  gasPrice?: bigint;
  timestamp: number;
  totalValue: bigint;
}

export interface GasEstimate {
  gasLimit: bigint;
  gasPrice: bigint;
  totalCost: bigint;
  estimatedTime: number; // seconds
}

export interface BatchSettlementConfig {
  maxChannels: number;
  minValue: bigint; // Minimum total value to justify batch settlement
  maxGasPrice: bigint; // Maximum gas price willing to pay
  timeThreshold: number; // Time in seconds before forcing settlement
}

interface UseSettlementManagerReturn {
  // Settlement operations
  settleChannel: (channelId: string) => Promise<SettlementTransaction>;
  batchSettle: (channelIds: string[]) => Promise<SettlementTransaction>;

  // Gas optimization
  estimateSettlementGas: (channelIds: string[]) => Promise<GasEstimate>;
  getOptimalGasPrice: () => Promise<bigint>;

  // Settlement monitoring
  pendingSettlements: SettlementTransaction[];
  settlementHistory: SettlementTransaction[];

  // Configuration
  batchConfig: BatchSettlementConfig;
  updateBatchConfig: (config: Partial<BatchSettlementConfig>) => void;

  // State
  isProcessing: boolean;
  error: string | null;
}

export function useSettlementManager(): UseSettlementManagerReturn {
  const { address } = useAccount();
  const { writeContractAsync } = useWriteContract();
  const { channels } = useStateChannelManager();

  // State
  const [pendingSettlements, setPendingSettlements] = useState<SettlementTransaction[]>([]);
  const [settlementHistory, setSettlementHistory] = useState<SettlementTransaction[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [batchConfig, setBatchConfig] = useState<BatchSettlementConfig>({
    maxChannels: 10,
    minValue: parseEther("0.01"), // 0.01 ETH minimum
    maxGasPrice: parseEther("0.000000050"), // 50 gwei max
    timeThreshold: 3600, // 1 hour
  });

  // Settlement contract ABI (mock - replace with actual Yellow settlement contract)
  const SETTLEMENT_ABI = [
    {
      name: "settleChannel",
      type: "function",
      stateMutability: "nonpayable",
      inputs: [
        { name: "channelId", type: "bytes32" },
        { name: "finalBalance", type: "uint256" },
        { name: "signatures", type: "bytes[]" },
      ],
      outputs: [],
    },
    {
      name: "batchSettle",
      type: "function",
      stateMutability: "nonpayable",
      inputs: [
        { name: "channelIds", type: "bytes32[]" },
        { name: "finalBalances", type: "uint256[]" },
        { name: "signatures", type: "bytes[][]" },
      ],
      outputs: [],
    },
  ] as const;

  const SETTLEMENT_CONTRACT = process.env.NEXT_PUBLIC_YELLOW_SETTLEMENT_CONTRACT as `0x${string}`;

  const estimateSettlementGas = useCallback(async (channelIds: string[]): Promise<GasEstimate> => {
    // TODO: Implement actual gas estimation with Yellow settlement contract
    const baseGas = 21000n;
    const perChannelGas = 50000n;
    const gasLimit = baseGas + BigInt(channelIds.length) * perChannelGas;

    const gasPrice = await getOptimalGasPrice();
    const totalCost = gasLimit * gasPrice;

    // Estimate time based on gas price (higher gas = faster confirmation)
    const estimatedTime = gasPrice > parseEther("0.000000030") ? 60 : 180; // 1-3 minutes

    return {
      gasLimit,
      gasPrice,
      totalCost,
      estimatedTime,
    };
  }, []);

  const getOptimalGasPrice = useCallback(async (): Promise<bigint> => {
    // TODO: Implement actual gas price oracle integration
    // For now, return a reasonable gas price for Base network
    return parseEther("0.000000020"); // 20 gwei
  }, []);

  const settleChannel = useCallback(
    async (channelId: string): Promise<SettlementTransaction> => {
      if (!address || !SETTLEMENT_CONTRACT) {
        throw new Error("Wallet not connected or settlement contract not configured");
      }

      const channel = channels.find(c => c.id === channelId);
      if (!channel) {
        throw new Error("Channel not found");
      }

      setIsProcessing(true);
      setError(null);

      try {
        console.log("🟡 Starting settlement for channel:", channelId);

        // Estimate gas
        const gasEstimate = await estimateSettlementGas([channelId]);

        if (gasEstimate.gasPrice > batchConfig.maxGasPrice) {
          throw new Error(
            `Gas price too high: ${formatUnits(gasEstimate.gasPrice, 9)} gwei > ${formatUnits(batchConfig.maxGasPrice, 9)} gwei`,
          );
        }

        // Create settlement transaction record
        const settlementTx: SettlementTransaction = {
          id: `settlement_${Date.now()}`,
          channelIds: [channelId],
          type: "single",
          status: "pending",
          timestamp: Date.now(),
          totalValue: channel.balance.user,
        };

        setPendingSettlements(prev => [...prev, settlementTx]);

        // TODO: Generate proper signatures for settlement
        const mockSignatures = ["0x..."];

        // Execute settlement on-chain
        const txHash = await writeContractAsync({
          address: SETTLEMENT_CONTRACT,
          abi: SETTLEMENT_ABI,
          functionName: "settleChannel",
          args: [channelId as `0x${string}`, channel.balance.user, mockSignatures],
          gas: gasEstimate.gasLimit,
          gasPrice: gasEstimate.gasPrice,
        });

        // Update settlement record
        const updatedTx = {
          ...settlementTx,
          transactionHash: txHash,
          status: "confirmed" as const,
        };

        setPendingSettlements(prev => prev.filter(tx => tx.id !== settlementTx.id));
        setSettlementHistory(prev => [updatedTx, ...prev.slice(0, 19)]); // Keep last 20

        toast.success(`Channel settled successfully! Gas used: ${formatUnits(gasEstimate.totalCost, 18)} ETH`);
        console.log("🟡 Settlement completed:", updatedTx);

        return updatedTx;
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Settlement failed";
        setError(errorMessage);

        // Update failed settlement
        setPendingSettlements(prev =>
          prev.map(tx => (tx.channelIds.includes(channelId) ? { ...tx, status: "failed" as const } : tx)),
        );

        toast.error(`Settlement failed: ${errorMessage}`);
        throw err;
      } finally {
        setIsProcessing(false);
      }
    },
    [address, SETTLEMENT_CONTRACT, channels, batchConfig.maxGasPrice, estimateSettlementGas, writeContractAsync],
  );

  const batchSettle = useCallback(
    async (channelIds: string[]): Promise<SettlementTransaction> => {
      if (!address || !SETTLEMENT_CONTRACT) {
        throw new Error("Wallet not connected or settlement contract not configured");
      }

      if (channelIds.length === 0) {
        throw new Error("No channels to settle");
      }

      if (channelIds.length > batchConfig.maxChannels) {
        throw new Error(`Too many channels: ${channelIds.length} > ${batchConfig.maxChannels}`);
      }

      const channelsToSettle = channels.filter(c => channelIds.includes(c.id));
      const totalValue = channelsToSettle.reduce((sum, c) => sum + c.balance.user, 0n);

      if (totalValue < batchConfig.minValue) {
        throw new Error(
          `Total value too low: ${formatUnits(totalValue, 18)} ETH < ${formatUnits(batchConfig.minValue, 18)} ETH`,
        );
      }

      setIsProcessing(true);
      setError(null);

      try {
        console.log("🟡 Starting batch settlement for channels:", channelIds);

        // Estimate gas for batch settlement
        const gasEstimate = await estimateSettlementGas(channelIds);

        if (gasEstimate.gasPrice > batchConfig.maxGasPrice) {
          throw new Error(`Gas price too high: ${formatUnits(gasEstimate.gasPrice, 9)} gwei`);
        }

        // Create batch settlement transaction record
        const batchTx: SettlementTransaction = {
          id: `batch_settlement_${Date.now()}`,
          channelIds,
          type: "batch",
          status: "pending",
          timestamp: Date.now(),
          totalValue,
        };

        setPendingSettlements(prev => [...prev, batchTx]);

        // TODO: Generate proper signatures for each channel
        const mockSignatures = channelIds.map(() => ["0x..."]);
        const finalBalances = channelsToSettle.map(c => c.balance.user);

        // Execute batch settlement on-chain
        const txHash = await writeContractAsync({
          address: SETTLEMENT_CONTRACT,
          abi: SETTLEMENT_ABI,
          functionName: "batchSettle",
          args: [channelIds as `0x${string}`[], finalBalances, mockSignatures],
          gas: gasEstimate.gasLimit,
          gasPrice: gasEstimate.gasPrice,
        });

        // Update settlement record
        const updatedTx = {
          ...batchTx,
          transactionHash: txHash,
          status: "confirmed" as const,
          gasUsed: gasEstimate.gasLimit,
          gasPrice: gasEstimate.gasPrice,
        };

        setPendingSettlements(prev => prev.filter(tx => tx.id !== batchTx.id));
        setSettlementHistory(prev => [updatedTx, ...prev.slice(0, 19)]);

        const gasCostEth = formatUnits(gasEstimate.totalCost, 18);
        toast.success(`Batch settlement completed! ${channelIds.length} channels settled. Gas cost: ${gasCostEth} ETH`);
        console.log("🟡 Batch settlement completed:", updatedTx);

        return updatedTx;
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Batch settlement failed";
        setError(errorMessage);

        // Update failed settlement
        setPendingSettlements(prev =>
          prev.map(tx => (tx.id.includes("batch") ? { ...tx, status: "failed" as const } : tx)),
        );

        toast.error(`Batch settlement failed: ${errorMessage}`);
        throw err;
      } finally {
        setIsProcessing(false);
      }
    },
    [address, SETTLEMENT_CONTRACT, channels, batchConfig, estimateSettlementGas, writeContractAsync],
  );

  const updateBatchConfig = useCallback((config: Partial<BatchSettlementConfig>) => {
    setBatchConfig(prev => ({ ...prev, ...config }));
    toast.success("Settlement configuration updated");
  }, []);

  // Auto-batch settlement logic
  useEffect(() => {
    const checkBatchSettlement = () => {
      const openChannels = channels.filter(c => c.status === "open");

      // Find channels that meet batch criteria
      const candidateChannels = openChannels.filter(channel => {
        const timeSinceUpdate = Date.now() - channel.lastUpdate;
        return timeSinceUpdate > batchConfig.timeThreshold * 1000;
      });

      if (candidateChannels.length >= 2) {
        const totalValue = candidateChannels.reduce((sum, c) => sum + c.balance.user, 0n);

        if (totalValue >= batchConfig.minValue) {
          const channelIds = candidateChannels.slice(0, batchConfig.maxChannels).map(c => c.id);

          console.log("🟡 Auto-batching settlement for channels:", channelIds);
          batchSettle(channelIds).catch(error => {
            console.error("Auto-batch settlement failed:", error);
          });
        }
      }
    };

    // Check every 5 minutes
    const interval = setInterval(checkBatchSettlement, 300000);
    return () => clearInterval(interval);
  }, [channels, batchConfig, batchSettle]);

  return {
    settleChannel,
    batchSettle,
    estimateSettlementGas,
    getOptimalGasPrice,
    pendingSettlements,
    settlementHistory,
    batchConfig,
    updateBatchConfig,
    isProcessing,
    error,
  };
}

/**
 * Component for settlement configuration
 */
interface SettlementConfigProps {
  config: BatchSettlementConfig;
  onUpdate: (config: Partial<BatchSettlementConfig>) => void;
}

export function SettlementConfig({ config, onUpdate }: SettlementConfigProps) {
  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4">
      <h3 className="font-semibold text-gray-900 mb-3">Settlement Configuration</h3>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Max Channels per Batch</label>
          <input
            type="number"
            value={config.maxChannels}
            onChange={e => onUpdate({ maxChannels: parseInt(e.target.value) })}
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm"
            min="1"
            max="50"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Minimum Batch Value (ETH)</label>
          <input
            type="number"
            step="0.001"
            value={formatUnits(config.minValue, 18)}
            onChange={e => onUpdate({ minValue: parseEther(e.target.value || "0") })}
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Max Gas Price (gwei)</label>
          <input
            type="number"
            value={formatUnits(config.maxGasPrice, 9)}
            onChange={e => onUpdate({ maxGasPrice: parseEther(`0.000000${e.target.value || "0"}`) })}
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Time Threshold (seconds)</label>
          <input
            type="number"
            value={config.timeThreshold}
            onChange={e => onUpdate({ timeThreshold: parseInt(e.target.value) })}
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm"
            min="60"
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Component for displaying settlement history
 */
interface SettlementHistoryProps {
  settlements: SettlementTransaction[];
}

export function SettlementHistory({ settlements }: SettlementHistoryProps) {
  if (settlements.length === 0) {
    return (
      <div className="text-center text-gray-500 py-8">
        <p>No settlements yet</p>
        <p className="text-sm">Settlement transactions will appear here</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <h3 className="font-semibold text-gray-900">Settlement History</h3>

      {settlements.map(settlement => (
        <div key={settlement.id} className="border border-gray-200 rounded-lg p-3">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">
                {settlement.type === "batch" ? "📦" : "📄"} {settlement.type.toUpperCase()}
              </span>
              <span
                className={`px-2 py-1 rounded-full text-xs ${
                  settlement.status === "confirmed"
                    ? "bg-green-100 text-green-800"
                    : settlement.status === "failed"
                      ? "bg-red-100 text-red-800"
                      : "bg-yellow-100 text-yellow-800"
                }`}
              >
                {settlement.status}
              </span>
            </div>
            <span className="text-xs text-gray-500">{new Date(settlement.timestamp).toLocaleString()}</span>
          </div>

          <div className="text-sm text-gray-600">
            <p>Channels: {settlement.channelIds.length}</p>
            <p>Value: {formatUnits(settlement.totalValue, 18)} ETH</p>
            {settlement.transactionHash && (
              <p>
                TX: {settlement.transactionHash.slice(0, 10)}...{settlement.transactionHash.slice(-8)}
              </p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
