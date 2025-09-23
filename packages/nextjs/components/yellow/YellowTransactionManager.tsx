/**
 * Yellow Transaction Manager
 *
 * Handles all transaction-related operations for Yellow SDK,
 * including swap execution, transaction monitoring, and error handling.
 */
import React, { useCallback, useState } from "react";
import { useYellowSDK } from "./YellowSDKProvider";
import { toast } from "react-hot-toast";
import { formatUnits, parseEther, parseUnits } from "viem";

export interface YellowSwapParams {
  tokenIn: string;
  tokenOut: string;
  amountIn: number; // Amount in human-readable format
  slippageTolerance?: number; // Percentage (e.g., 2 for 2%)
  tokenInDecimals?: number;
  tokenOutDecimals?: number;
}

export interface YellowTransactionResult {
  transactionId: string;
  hash?: string;
  status: "pending" | "confirmed" | "failed";
  timestamp: number;
  gasUsed?: bigint;
  amountOut?: bigint;
}

export interface YellowTransactionManagerHook {
  // Swap functions
  executeSwap: (params: YellowSwapParams) => Promise<YellowTransactionResult>;

  // Transaction state
  isProcessing: boolean;
  lastTransaction: YellowTransactionResult | null;
  transactionHistory: YellowTransactionResult[];

  // Error handling
  error: string | null;
  clearError: () => void;

  // Utility functions
  estimateSwapOutput: (params: YellowSwapParams) => Promise<bigint>;
  calculateMinOutput: (expectedOutput: bigint, slippage: number) => bigint;
}

export function useYellowTransactionManager(): YellowTransactionManagerHook {
  const { executeSwap: sdkExecuteSwap, isConnected, getBalance } = useYellowSDK();

  // State
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastTransaction, setLastTransaction] = useState<YellowTransactionResult | null>(null);
  const [transactionHistory, setTransactionHistory] = useState<YellowTransactionResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const estimateSwapOutput = useCallback(async (params: YellowSwapParams): Promise<bigint> => {
    // TODO: Implement actual price estimation using Yellow SDK
    // For now, return a mock estimate
    const { amountIn, tokenInDecimals = 18 } = params;
    const amountInWei = parseUnits(amountIn.toString(), tokenInDecimals);

    // Mock calculation: assume 1:1000 ratio for demonstration
    const mockRate = 1000n;
    return amountInWei * mockRate;
  }, []);

  const calculateMinOutput = useCallback((expectedOutput: bigint, slippage: number): bigint => {
    const slippageBasisPoints = BigInt(Math.floor(slippage * 100));
    const slippageAmount = (expectedOutput * slippageBasisPoints) / 10000n;
    return expectedOutput - slippageAmount;
  }, []);

  const executeSwap = useCallback(
    async (params: YellowSwapParams): Promise<YellowTransactionResult> => {
      if (!isConnected) {
        throw new Error("Yellow SDK not connected");
      }

      const {
        tokenIn,
        tokenOut,
        amountIn,
        slippageTolerance = 2,
        tokenInDecimals = 18,
        tokenOutDecimals = 18,
      } = params;

      setIsProcessing(true);
      setError(null);

      try {
        console.log("🟡 Starting Yellow SDK swap:", {
          tokenIn,
          tokenOut,
          amountIn,
          slippageTolerance,
        });

        // Convert amount to wei
        const amountInWei = parseUnits(amountIn.toString(), tokenInDecimals);

        // Estimate expected output
        const expectedOutput = await estimateSwapOutput(params);
        const minAmountOut = calculateMinOutput(expectedOutput, slippageTolerance);

        console.log("🟡 Swap estimation:", {
          amountInWei: amountInWei.toString(),
          expectedOutput: expectedOutput.toString(),
          minAmountOut: minAmountOut.toString(),
        });

        // Execute swap through Yellow SDK
        const sdkParams = {
          tokenIn,
          tokenOut,
          amountIn: amountInWei,
          minAmountOut,
          slippageTolerance,
        };

        const transaction = await sdkExecuteSwap(sdkParams);

        // Convert to our result format
        const result: YellowTransactionResult = {
          transactionId: transaction.id,
          hash: transaction.hash,
          status: transaction.status,
          timestamp: transaction.timestamp,
          gasUsed: transaction.gasUsed,
          amountOut: expectedOutput, // TODO: Get actual amount from transaction result
        };

        // Update state
        setLastTransaction(result);
        setTransactionHistory(prev => [result, ...prev.slice(0, 9)]); // Keep last 10 transactions

        // Show success notification
        toast.success(
          `Swap executed successfully! ${formatUnits(amountInWei, tokenInDecimals)} → ${formatUnits(expectedOutput, tokenOutDecimals)}`,
        );

        console.log("🟡 Swap completed:", result);
        return result;
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Swap failed";
        setError(errorMessage);

        // Show error notification
        toast.error(`Swap failed: ${errorMessage}`);

        console.error("🔴 Swap failed:", err);
        throw err;
      } finally {
        setIsProcessing(false);
      }
    },
    [isConnected, sdkExecuteSwap, estimateSwapOutput, calculateMinOutput],
  );

  return {
    executeSwap,
    isProcessing,
    lastTransaction,
    transactionHistory,
    error,
    clearError,
    estimateSwapOutput,
    calculateMinOutput,
  };
}

/**
 * Component for displaying transaction status
 */
interface YellowTransactionStatusProps {
  transaction: YellowTransactionResult;
  onClose?: () => void;
}

export function YellowTransactionStatus({ transaction, onClose }: YellowTransactionStatusProps) {
  const getStatusColor = (status: string) => {
    switch (status) {
      case "pending":
        return "text-yellow-600";
      case "confirmed":
        return "text-green-600";
      case "failed":
        return "text-red-600";
      default:
        return "text-gray-600";
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "pending":
        return "⏳";
      case "confirmed":
        return "✅";
      case "failed":
        return "❌";
      default:
        return "❓";
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold text-gray-900">Transaction Status</h3>
        {onClose && (
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            ✕
          </button>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <span className="text-lg">{getStatusIcon(transaction.status)}</span>
          <span className={`font-medium ${getStatusColor(transaction.status)}`}>
            {transaction.status.toUpperCase()}
          </span>
        </div>

        <div className="text-sm text-gray-600">
          <p>ID: {transaction.transactionId}</p>
          {transaction.hash && (
            <p>
              Hash: {transaction.hash.slice(0, 10)}...{transaction.hash.slice(-8)}
            </p>
          )}
          <p>Time: {new Date(transaction.timestamp).toLocaleTimeString()}</p>
          {transaction.gasUsed && <p>Gas Used: {transaction.gasUsed.toString()}</p>}
        </div>
      </div>
    </div>
  );
}

/**
 * Component for displaying transaction history
 */
interface YellowTransactionHistoryProps {
  transactions: YellowTransactionResult[];
  maxItems?: number;
}

export function YellowTransactionHistory({ transactions, maxItems = 5 }: YellowTransactionHistoryProps) {
  const displayTransactions = transactions.slice(0, maxItems);

  if (displayTransactions.length === 0) {
    return (
      <div className="text-center text-gray-500 py-8">
        <p>No transactions yet</p>
        <p className="text-sm">Your Yellow SDK transactions will appear here</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <h3 className="font-semibold text-gray-900">Recent Transactions</h3>

      {displayTransactions.map(tx => (
        <div key={tx.transactionId} className="border border-gray-200 rounded-lg p-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm">
                {tx.status === "pending" && "⏳"}
                {tx.status === "confirmed" && "✅"}
                {tx.status === "failed" && "❌"}
              </span>
              <span className="font-mono text-sm text-gray-600">{tx.transactionId.slice(0, 8)}...</span>
            </div>

            <span className="text-xs text-gray-500">{new Date(tx.timestamp).toLocaleTimeString()}</span>
          </div>

          {tx.amountOut && (
            <div className="text-xs text-gray-600 mt-1">Output: {formatUnits(tx.amountOut, 18)} tokens</div>
          )}
        </div>
      ))}
    </div>
  );
}
