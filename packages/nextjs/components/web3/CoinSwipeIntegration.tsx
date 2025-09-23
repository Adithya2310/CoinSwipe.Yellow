/**
 * CoinSwipe Smart Contract Integration
 * 
 * This component provides the integration layer between the UI and the CoinSwipe smart contract
 * running on a forked Base mainnet via Hardhat network.
 * 
 * Key Features:
 * - Handles ETH to Token swaps (Buy function)
 * - Handles Token to ETH swaps (Sell function) 
 * - Manages WETH wrapping/unwrapping
 * - Integrates with Web3Auth embedded wallet
 * - Uses real Uniswap V2 liquidity on Base mainnet fork
 */

import { useAccount } from "wagmi";
import { parseEther, parseUnits } from "viem";
import { useScaffoldWriteContract } from "~~/hooks/scaffold-eth";
import { useDeployedContractInfo } from "~~/hooks/scaffold-eth";
import { useWriteContract } from "wagmi";

// Base network addresses
export const CONTRACTS = {
  WETH: "0x4200000000000000000000000000000000000006", // Base WETH
  USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", // Base USDC
  UNISWAP_V2_ROUTER: "0x4752ba5dbc23f44d87826276bf6fd6b1c372ad24", // Base Uniswap V2 Router
} as const;

// Standard ERC20 ABI functions we need
export const WETH_ABI = [
  {
    name: 'deposit',
    type: 'function',
    stateMutability: 'payable',
    inputs: [],
    outputs: []
  },
  {
    name: 'approve',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' }
    ],
    outputs: [{ name: '', type: 'bool' }]
  },
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }]
  }
] as const;

export const ERC20_ABI = [
  {
    name: 'approve',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' }
    ],
    outputs: [{ name: '', type: 'bool' }]
  },
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }]
  }
] as const;

export interface SwapParams {
  tokenAddress: string;
  amount: number;
  slippageTolerance?: number; // Default 2%
}

export interface SellParams extends SwapParams {
  percentage: number; // Percentage of holdings to sell
}

/**
 * Hook for CoinSwipe contract integration
 */
export function useCoinSwapeIntegration() {
  const { address } = useAccount();
  
  // Contract hooks
  const { writeContractAsync: writeCoinSwipeAsync, isMining } = useScaffoldWriteContract({
    contractName: "CoinSwipe",
  });
  
  const { writeContractAsync: writeERC20Async } = useWriteContract();
  
  const { data: coinSwipeContract } = useDeployedContractInfo({
    contractName: "CoinSwipe",
  });

  /**
   * Buy tokens with ETH (ETH -> WETH -> Token)
   * 
   * Process:
   * 1. Wrap ETH to WETH
   * 2. Approve CoinSwipe to spend WETH  
   * 3. Call swapETHToToken
   */
  const buyToken = async (params: SwapParams): Promise<{
    wrapTx: string;
    approvalTx: string;
    swapTx: string;
  }> => {
    if (!address) throw new Error('Wallet not connected');
    if (!coinSwipeContract) throw new Error('CoinSwipe contract not deployed');

    const { tokenAddress, amount, slippageTolerance = 2 } = params;
    const ethAmountWei = parseEther(amount.toString());
    
    // Calculate minimum tokens with slippage protection
    // TODO: Get real token decimals and price data
    const estimatedTokens = amount * 1000; // Rough estimate
    const minTokens = BigInt(Math.floor(estimatedTokens * (100 - slippageTolerance) / 100 * Math.pow(10, 18)));

    console.log('🔄 Starting buy process:', { tokenAddress, amount, minTokens: minTokens.toString() });

    // Step 1: Wrap ETH to WETH
    console.log('Step 1: Wrapping ETH to WETH...');
    const wrapTx = await writeERC20Async({
      address: CONTRACTS.WETH as `0x${string}`,
      abi: WETH_ABI,
      functionName: 'deposit',
      args: [],
      value: ethAmountWei,
    });

    // Step 2: Approve CoinSwipe to spend WETH
    console.log('Step 2: Approving WETH spend...');
    const approvalTx = await writeERC20Async({
      address: CONTRACTS.WETH as `0x${string}`,
      abi: WETH_ABI,
      functionName: 'approve',
      args: [coinSwipeContract.address, ethAmountWei],
    });

    // Step 3: Swap WETH to Token
    console.log('Step 3: Swapping WETH to Token...');
    const swapTx = await writeCoinSwipeAsync({
      functionName: "swapETHToToken",
      args: [
        tokenAddress as `0x${string}`,
        ethAmountWei,
        minTokens
      ],
    });

    console.log('✅ Buy completed:', { wrapTx, approvalTx, swapTx });
    return { wrapTx: wrapTx as string, approvalTx: approvalTx as string, swapTx: swapTx as string };
  };

  /**
   * Sell tokens for ETH (Token -> WETH)
   * 
   * Process:
   * 1. Approve CoinSwipe to spend tokens
   * 2. Call swapTokenToETH  
   */
  const sellToken = async (params: SellParams): Promise<{
    approvalTx: string;
    swapTx: string;
  }> => {
    if (!address) throw new Error('Wallet not connected');
    if (!coinSwipeContract) throw new Error('CoinSwipe contract not deployed');

    const { tokenAddress, amount, percentage, slippageTolerance = 2 } = params;
    
    // Calculate sell amount (percentage of holdings)
    const sellAmount = (amount * percentage) / 100;
    const sellAmountWei = parseUnits(sellAmount.toString(), 18); // Assuming 18 decimals
    
    // Calculate minimum ETH with slippage protection  
    // TODO: Get real token price data
    const estimatedEthValue = sellAmount * 0.001; // Rough estimate
    const minEthWei = parseEther((estimatedEthValue * (100 - slippageTolerance) / 100).toString());

    console.log('🔄 Starting sell process:', { 
      tokenAddress, 
      sellAmount, 
      sellAmountWei: sellAmountWei.toString(),
      minEthWei: minEthWei.toString(),
      percentage 
    });

    // Step 1: Approve CoinSwipe to spend tokens
    console.log('Step 1: Approving token spend...');
    const approvalTx = await writeERC20Async({
      address: tokenAddress as `0x${string}`,
      abi: ERC20_ABI,
      functionName: 'approve',
      args: [coinSwipeContract.address, sellAmountWei],
    });

    // Step 2: Swap Token to WETH
    console.log('Step 2: Swapping Token to WETH...');
    const swapTx = await writeCoinSwipeAsync({
      functionName: "swapTokenToETH",
      args: [
        tokenAddress as `0x${string}`,
        sellAmountWei,
        minEthWei
      ],
    });

    console.log('✅ Sell completed:', { approvalTx, swapTx });
    return { approvalTx: approvalTx as string, swapTx: swapTx as string };
  };

  return {
    buyToken,
    sellToken,
    isMining,
    coinSwipeContract,
    isReady: !!address && !!coinSwipeContract
  };
}

/**
 * Component that provides CoinSwipe integration status
 */
export function CoinSwipeStatus() {
  const { isReady, coinSwipeContract, isMining } = useCoinSwapeIntegration();
  
  return (
    <div className="p-4 bg-gray-100 rounded-lg">
      <h3 className="font-bold mb-2">🔗 CoinSwipe Integration Status</h3>
      <div className="space-y-1 text-sm">
        <div className={`flex items-center gap-2 ${isReady ? 'text-green-600' : 'text-red-600'}`}>
          <span>{isReady ? '✅' : '❌'}</span>
          <span>Contract Ready: {isReady ? 'Yes' : 'No'}</span>
        </div>
        {coinSwipeContract && (
          <div className="text-gray-600">
            <span>📍 Contract: {coinSwipeContract.address}</span>
          </div>
        )}
        <div className="text-gray-600">
          <span>🌐 Network: Hardhat (Base Fork)</span>
        </div>
        <div className="text-gray-600">
          <span>🏦 DEX: Uniswap V2 on Base</span>
        </div>
        {isMining && (
          <div className="text-yellow-600">
            <span>⚡ Yellow SDK Processing...</span>
          </div>
        )}
      </div>
    </div>
  );
}
