/**
 * Yellow CoinSwipe Integration
 * 
 * This component replaces the traditional CoinSwipeIntegration.tsx with Yellow SDK
 * state channel-based trading for instant, low-cost transactions.
 */

import React from 'react';
import { useAccount } from 'wagmi';
import { parseEther, parseUnits, formatUnits } from 'viem';
import { useYellowSDK, useYellowSwap } from './YellowSDKProvider';
import { useYellowTransactionManager, YellowSwapParams } from './YellowTransactionManager';
import { useYellowWebSocket } from './YellowWebSocket';
import { toast } from 'react-hot-toast';

// Yellow Network contract addresses (Base compatible)
export const YELLOW_CONTRACTS = {
  WETH: "0x4200000000000000000000000000000000000006", // Base WETH
  USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", // Base USDC
  YELLOW_ROUTER: process.env.NEXT_PUBLIC_YELLOW_SETTLEMENT_CONTRACT || "0x...", // Yellow Router
} as const;

export interface YellowSwapInterface {
  tokenAddress: string;
  amount: number;
  slippageTolerance?: number;
}

export interface YellowSellInterface extends YellowSwapInterface {
  percentage: number;
}

/**
 * Hook for Yellow CoinSwipe integration - replaces useCoinSwapeIntegration
 */
export function useYellowCoinSwipeIntegration() {
  const { address } = useAccount();
  const { isConnected, activeChannels, getBalance } = useYellowSDK();
  const { swapTokens, isReady, isProcessing } = useYellowSwap();
  const { executeSwap } = useYellowTransactionManager();
  const { isConnected: wsConnected } = useYellowWebSocket();

  /**
   * Buy tokens with ETH using Yellow SDK state channels
   * This replaces the multi-step ETH -> WETH -> Token process
   */
  const buyToken = async (params: YellowSwapInterface) => {
    if (!address) throw new Error('Wallet not connected');
    if (!isConnected) throw new Error('Yellow SDK not connected');
    if (!isReady) throw new Error('Yellow SDK not ready');

    const { tokenAddress, amount, slippageTolerance = 2 } = params;

    console.log('🟡 Starting Yellow SDK buy:', {
      tokenAddress,
      amount,
      slippageTolerance,
      activeChannels: activeChannels.length
    });

    try {
      // Prepare swap parameters for Yellow SDK
      const swapParams: YellowSwapParams = {
        tokenIn: YELLOW_CONTRACTS.WETH, // ETH (will be wrapped automatically)
        tokenOut: tokenAddress,
        amountIn: amount,
        slippageTolerance,
        tokenInDecimals: 18,
        tokenOutDecimals: 18 // TODO: Get actual token decimals
      };

      // Execute swap through Yellow SDK state channels
      const result = await executeSwap(swapParams);

      console.log('🟡 Yellow SDK buy completed:', result);
      
      // Show success notification
      toast.success(`🟡 Instant swap completed! ${amount} ETH → tokens`);

      return {
        transactionId: result.transactionId,
        hash: result.hash,
        status: result.status,
        timestamp: result.timestamp
      };

    } catch (error: any) {
      console.error('🔴 Yellow SDK buy failed:', error);
      
      // Show error notification
      toast.error(`Yellow SDK swap failed: ${error.message}`);
      
      throw error;
    }
  };

  /**
   * Sell tokens for ETH using Yellow SDK state channels
   * This replaces the multi-step Token -> WETH -> ETH process
   */
  const sellToken = async (params: YellowSellInterface) => {
    if (!address) throw new Error('Wallet not connected');
    if (!isConnected) throw new Error('Yellow SDK not connected');
    if (!isReady) throw new Error('Yellow SDK not ready');

    const { tokenAddress, amount, percentage, slippageTolerance = 2 } = params;

    console.log('🟡 Starting Yellow SDK sell:', {
      tokenAddress,
      amount,
      percentage,
      slippageTolerance
    });

    try {
      // Calculate sell amount based on percentage
      const sellAmount = (amount * percentage) / 100;

      // Prepare swap parameters for Yellow SDK
      const swapParams: YellowSwapParams = {
        tokenIn: tokenAddress,
        tokenOut: YELLOW_CONTRACTS.WETH, // Will be unwrapped to ETH automatically
        amountIn: sellAmount,
        slippageTolerance,
        tokenInDecimals: 18, // TODO: Get actual token decimals
        tokenOutDecimals: 18
      };

      // Execute swap through Yellow SDK state channels
      const result = await executeSwap(swapParams);

      console.log('🟡 Yellow SDK sell completed:', result);
      
      // Show success notification
      toast.success(`🟡 Instant sell completed! ${sellAmount} tokens → ETH`);

      return {
        transactionId: result.transactionId,
        hash: result.hash,
        status: result.status,
        timestamp: result.timestamp
      };

    } catch (error: any) {
      console.error('🔴 Yellow SDK sell failed:', error);
      
      // Show error notification
      toast.error(`Yellow SDK sell failed: ${error.message}`);
      
      throw error;
    }
  };

  /**
   * Get token balance using Yellow SDK
   */
  const getTokenBalance = async (tokenAddress?: string): Promise<bigint> => {
    if (!isConnected) throw new Error('Yellow SDK not connected');
    
    return await getBalance(tokenAddress);
  };

  return {
    // Core functions
    buyToken,
    sellToken,
    getTokenBalance,
    
    // State
    isProcessing,
    isReady: isReady && wsConnected,
    isConnected,
    
    // Yellow SDK specific
    activeChannels: activeChannels.length,
    wsConnected,
    
    // Compatibility with existing code
    isMining: isProcessing, // Alias for compatibility
    coinSwipeContract: { address: YELLOW_CONTRACTS.YELLOW_ROUTER } // Mock for compatibility
  };
}

/**
 * Component that provides Yellow CoinSwipe integration status
 * This replaces CoinSwipeStatus from the original integration
 */
export function YellowCoinSwipeStatus() {
  const { isReady, isConnected, activeChannels, wsConnected, isProcessing } = useYellowCoinSwipeIntegration();
  
  return (
    <div className="p-4 bg-gradient-to-r from-yellow-50 to-orange-50 border border-yellow-200 rounded-lg">
      <h3 className="font-bold mb-2 text-yellow-800">🟡 Yellow SDK Integration Status</h3>
      <div className="space-y-1 text-sm">
        <div className={`flex items-center gap-2 ${isReady ? 'text-green-600' : 'text-red-600'}`}>
          <span>{isReady ? '✅' : '❌'}</span>
          <span>Yellow SDK Ready: {isReady ? 'Yes' : 'No'}</span>
        </div>
        
        <div className={`flex items-center gap-2 ${isConnected ? 'text-green-600' : 'text-red-600'}`}>
          <span>{isConnected ? '🟢' : '🔴'}</span>
          <span>State Channels: {isConnected ? 'Connected' : 'Disconnected'}</span>
        </div>
        
        <div className={`flex items-center gap-2 ${wsConnected ? 'text-green-600' : 'text-red-600'}`}>
          <span>{wsConnected ? '📡' : '📵'}</span>
          <span>WebSocket: {wsConnected ? 'Connected' : 'Disconnected'}</span>
        </div>
        
        <div className="text-yellow-700">
          <span>🔗 Active Channels: {activeChannels}</span>
        </div>
        
        <div className="text-yellow-700">
          <span>🌐 Network: Yellow Network (Base Compatible)</span>
        </div>
        
        <div className="text-yellow-700">
          <span>⚡ Protocol: Nitrolite (ERC-7824)</span>
        </div>
        
        {isProcessing && (
          <div className="text-blue-600 animate-pulse">
            <span>🔄 Processing Transaction...</span>
          </div>
        )}
      </div>
      
      {!isReady && (
        <div className="mt-3 p-2 bg-yellow-100 border border-yellow-300 rounded text-xs text-yellow-800">
          💡 <strong>Benefits of Yellow SDK:</strong>
          <ul className="mt-1 ml-4 list-disc">
            <li>Instant transactions (sub-second)</li>
            <li>90% lower gas costs</li>
            <li>Real-time price updates</li>
            <li>No waiting for confirmations</li>
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * Performance comparison component
 */
export function YellowPerformanceComparison() {
  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4">
      <h3 className="font-bold mb-3 text-gray-900">⚡ Performance Comparison</h3>
      
      <div className="grid grid-cols-2 gap-4 text-sm">
        <div className="space-y-2">
          <h4 className="font-semibold text-red-600">❌ Traditional DEX</h4>
          <ul className="space-y-1 text-gray-600">
            <li>• 30-60 second transactions</li>
            <li>• $5-15 gas per swap</li>
            <li>• 3 separate transactions</li>
            <li>• Network congestion delays</li>
            <li>• Manual confirmations</li>
          </ul>
        </div>
        
        <div className="space-y-2">
          <h4 className="font-semibold text-green-600">✅ Yellow SDK</h4>
          <ul className="space-y-1 text-gray-600">
            <li>• Sub-second execution</li>
            <li>• ~$0.50 settlement cost</li>
            <li>• Single off-chain operation</li>
            <li>• No network dependency</li>
            <li>• Automatic processing</li>
          </ul>
        </div>
      </div>
      
      <div className="mt-4 p-3 bg-gradient-to-r from-yellow-100 to-green-100 rounded-lg">
        <p className="text-sm font-medium text-gray-800">
          🚀 <strong>Result:</strong> 50x faster transactions, 90% lower costs, Web2-like user experience
        </p>
      </div>
    </div>
  );
}

