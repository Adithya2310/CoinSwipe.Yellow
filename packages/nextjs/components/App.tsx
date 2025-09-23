import React, { useCallback, useEffect, useState } from "react";
import { PortfolioItemUI, supabase } from "../lib/supabase";
// Import Supabase integration
import { TokenObject, supabaseService } from "../lib/supabaseService";
import LandingPage from "./pages/LandingPage";
import PortfolioPage from "./pages/PortfolioPage";
import TrendingSwipePage from "./pages/TrendingSwipePage";
import AccountBalance from "./ui/AccountBalance";
import DepositModal from "./ui/DepositModal";
// Import CoinSwipe components
import Navigation from "./ui/Navigation";
import { useWeb3AuthConnect } from "@web3auth/modal/react";
import { ethers } from "ethers";
import { formatUnits, parseEther, parseUnits } from "viem";
import { useAccount } from "wagmi";
import { useWriteContract } from "wagmi";
import { getBalance, readContract } from "wagmi/actions";
import { useDeployedContractInfo, useScaffoldWriteContract } from "~~/hooks/scaffold-eth";
import { wagmiConfig } from "~~/services/web3/wagmiConfig";

// Data types for backward compatibility
// interface Token {
//   id: string;
//   name: string;
//   symbol: string;
//   price: number;
//   pairAddress?: string;
// }

// Use PortfolioItemUI for compatibility with existing components
type PortfolioItem = PortfolioItemUI;

const defaultBuyAmount = 0.01;

function App() {
  const { isConnected } = useWeb3AuthConnect();
  const { address } = useAccount();

  // Smart contract integration
  const { writeContractAsync: writeCoinSwipeAsync, isMining } = useScaffoldWriteContract({
    contractName: "CoinSwipe",
  });

  // ERC20 token approval hook
  const { writeContractAsync: writeERC20Async } = useWriteContract();

  // Get CoinSwipe contract info for approvals
  const { data: coinSwipeContract, isLoading: isContractLoading } = useDeployedContractInfo({
    contractName: "CoinSwipe",
  });

  // Debug logging for contract loading
  React.useEffect(() => {
    console.log("🔗 CoinSwipe Contract Status:", {
      contract: coinSwipeContract?.address,
      isLoading: isContractLoading,
      chainId: address ? "Connected" : "Not connected",
    });
  }, [coinSwipeContract, isContractLoading, address]);

  // App state
  const [currentPage, setCurrentPage] = useState("landing");
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>([]);
  const [buyAmount, setBuyAmount] = useState(defaultBuyAmount);
  const [isDepositModalOpen, setIsDepositModalOpen] = useState(false);
  const [totalPortfolioValue, setTotalPortfolioValue] = useState(0);
  const [isLoadingPortfolio, setIsLoadingPortfolio] = useState(false);
  const [hasDefaultAmount, setHasDefaultAmount] = useState(false);
  const [isLoadingUserData, setIsLoadingUserData] = useState(false);
  console.log("Loading user data:", isLoadingUserData); // Use the variable

  // Convert TokenObject to PortfolioItemUI for compatibility
  const convertToPortfolioItemUI = (tokens: TokenObject[]): PortfolioItemUI[] => {
    return tokens.map(token => ({
      tokenId: token.address,
      token: {
        id: token.address,
        name: token.name,
        symbol: token.symbol,
        price: token.price,
        priceChange24h: 0, // Not available in new schema
        trustLevel: "medium" as const,
        icon: token.logo || "🪙",
        color: "#2563EB",
        contractAddress: token.address,
        pairAddress: undefined,
      },
      amount: token.amount || 0,
      value: token.value_eth || 0,
      purchasePrice: token.price,
      change: 0, // Calculate if needed
      totalInvested: token.value_eth || 0,
    }));
  };

  // Get token decimals
  const getTokenDecimals = async (tokenAddress: string): Promise<number> => {
    try {
      // Special cases for known tokens
      if (tokenAddress === "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913") {
        // USDC on Base
        return 6;
      }
      if (tokenAddress === "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb") {
        // DAI on Base
        return 18;
      }
      if (tokenAddress === "0x940181a94a35a4569e4529a3cdfb74e38fd98631") {
        // AERO on Base
        return 18;
      }
      if (tokenAddress === "0x2416092f143378750bb29b79ed961ab195cceea5") {
        // ezETH on Base
        return 18;
      }
      if (tokenAddress === "0x78a087d713be963bf307b18f2ff8122ef9a63ae9") {
        // TYBG on Base
        return 18;
      }

      // For other tokens, try to fetch decimals
      const decimals = await readContract(wagmiConfig, {
        address: tokenAddress as `0x${string}`,
        abi: [
          {
            name: "decimals",
            type: "function",
            stateMutability: "view",
            inputs: [],
            outputs: [{ name: "", type: "uint8" }],
          },
        ],
        functionName: "decimals",
        args: [],
      });

      return decimals as number;
    } catch (error) {
      console.warn(`Could not get decimals for ${tokenAddress}, using 18 as default:`, error);
      return 18; // Default to 18 decimals
    }
  };

  // Fetch actual token balance from blockchain
  const fetchTokenBalance = useCallback(
    async (tokenAddress: string): Promise<{ balance: bigint; decimals: number }> => {
      try {
        if (!address) return { balance: 0n, decimals: 18 };

        // Check if it's ETH (native token)
        if (
          tokenAddress === "0x0000000000000000000000000000000000000000" ||
          tokenAddress === "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE" ||
          tokenAddress === "0x4200000000000000000000000000000000000006"
        ) {
          // WETH on Base
          // For ETH, we need to get the native balance
          const balanceResult = await getBalance(wagmiConfig, {
            address: address as `0x${string}`,
          });
          return { balance: balanceResult.value, decimals: 18 };
        }

        // For ERC20 tokens, get decimals first
        const decimals = await getTokenDecimals(tokenAddress);

        // Then get balance
        const balance = await readContract(wagmiConfig, {
          address: tokenAddress as `0x${string}`,
          abi: [
            {
              name: "balanceOf",
              type: "function",
              stateMutability: "view",
              inputs: [{ name: "account", type: "address" }],
              outputs: [{ name: "", type: "uint256" }],
            },
          ],
          functionName: "balanceOf",
          args: [address],
        });

        return { balance: balance as bigint, decimals };
      } catch (error) {
        console.error(`Error fetching balance for token ${tokenAddress}:`, error);
        return { balance: 0n, decimals: 18 };
      }
    },
    [address],
  );

  // Load user portfolio with actual on-chain balances
  const loadUserPortfolio = useCallback(async () => {
    if (!address) return;

    setIsLoadingPortfolio(true);
    try {
      // Get historical portfolio data from Supabase
      const portfolioData = await supabaseService.getUserPortfolio(address);

      // Fetch actual balances for each token
      const portfolioWithBalances = await Promise.all(
        portfolioData.map(async (token: any) => {
          const { balance: actualBalance, decimals } = await fetchTokenBalance(token.address);

          // Convert balance to readable format using correct decimals
          const balanceInEth = parseFloat(formatUnits(actualBalance, decimals));

          // Calculate current value based on token price (price is in ETH per token)
          const currentValue = balanceInEth * (token.price || 0);

          console.log(`🔍 Token ${token.symbol} (${token.address}):`, {
            rawBalance: actualBalance.toString(),
            decimals,
            formattedBalance: balanceInEth,
            price: token.price,
            value: currentValue,
          });

          return {
            ...token,
            amount: balanceInEth, // Actual balance from blockchain
            value_eth: currentValue, // Current value in ETH
            actualBalance: actualBalance.toString(), // Raw balance for debugging
            decimals, // Store decimals for reference
          };
        }),
      );

      const convertedPortfolio = convertToPortfolioItemUI(portfolioWithBalances);
      setPortfolio(convertedPortfolio);

      const totalValue = portfolioWithBalances.reduce((sum, item) => sum + (item.value_eth || 0), 0);
      setTotalPortfolioValue(totalValue);

      console.log("📊 Portfolio loaded with actual balances:", {
        historicalTokens: portfolioData.length,
        tokensWithBalances: portfolioWithBalances.length,
        totalValue: totalValue.toFixed(6) + " ETH",
      });
    } catch (error) {
      console.error("Error loading portfolio:", error);
    } finally {
      setIsLoadingPortfolio(false);
    }
  }, [address, fetchTokenBalance]);

  // Load user settings (default amount)
  const loadUserSettings = useCallback(async () => {
    if (!address) return;

    setIsLoadingUserData(true);
    try {
      // Check if user exists without creating
      const existingUser = await supabaseService.getUserByWalletAddress(address);
      if (existingUser && existingUser.default_amount && existingUser.default_amount !== 0) {
        // User exists and has explicitly set a default amount
        setBuyAmount(existingUser.default_amount);
        setHasDefaultAmount(true);
      } else {
        // User doesn't exist OR exists but hasn't set a default amount
        setHasDefaultAmount(false);
        setBuyAmount(defaultBuyAmount);
      }
    } catch (error) {
      console.error("Error loading user settings:", error);
      setHasDefaultAmount(false);
    } finally {
      setIsLoadingUserData(false);
    }
  }, [address]);

  // Update current page based on connection status
  useEffect(() => {
    if (isConnected) {
      // Always go to trending when connected - this is our main landing page
      if (currentPage === "landing") {
        setCurrentPage("trending");
      }
    } else if (!isConnected) {
      // Show landing page when not connected
      setCurrentPage("landing");
      setHasDefaultAmount(false);
    }
  }, [isConnected, currentPage]);

  // Load portfolio data when user connects
  useEffect(() => {
    if (isConnected && address) {
      loadUserPortfolio();
      loadUserSettings();
    } else {
      // Reset portfolio when disconnected
      setPortfolio([]);
      setTotalPortfolioValue(0);
      setBuyAmount(defaultBuyAmount);
    }
  }, [isConnected, address, loadUserPortfolio, loadUserSettings]);

  const handleNavigation = (page: string) => {
    setCurrentPage(page);
  };

  const handleTokenPurchase = async (token: any, amount: number) => {
    if (!address) {
      console.error("No wallet address available");
      throw new Error("No wallet address available");
    }

    if (!coinSwipeContract) {
      console.error("CoinSwipe contract not deployed or loading...", {
        contract: coinSwipeContract,
        isLoading: isContractLoading,
      });
      throw new Error("CoinSwipe contract not deployed or still loading. Please wait for contract to load.");
    }

    if (isContractLoading) {
      console.error("Contract still loading...");
      throw new Error("Contract is still loading. Please wait.");
    }

    if (isMining) {
      console.log("Transaction already in progress...");
      return;
    }

    try {
      // Extract token data for Supabase
      const tokenData = {
        contractAddress: token.baseToken?.address || token.contractAddress || token.id,
        pairAddress: token.pairAddress,
        name: token.baseToken?.name || token.name,
        symbol: token.baseToken?.symbol || token.symbol,
        iconUrl: token.baseToken?.info?.imageUrl || token.info?.imageUrl,
        color: "#2563EB", // Use new blue theme color
        currentPrice: token.priceUsd ? parseFloat(token.priceUsd) : token.price || 0,
        priceChange24h: token.priceChange?.h24 || token.priceChange24h,
        liquidityUsd: token.liquidity?.usd,
        marketCap: token.marketCap,
        fdv: token.fdv,
        trustLevel: "medium" as const,
      };

      const pricePerToken = tokenData.currentPrice;
      const tokenAmount = amount / pricePerToken;

      // Smart contract parameters
      const tokenAddress = tokenData.contractAddress;
      if (!tokenAddress) {
        console.error("Token data:", tokenData);
        throw new Error("Token contract address not available. Token data: " + JSON.stringify(tokenData));
      }

      console.log("Token data received:", {
        tokenData,
        tokenAddress,
        tokenName: tokenData.name,
        tokenSymbol: tokenData.symbol,
      });

      // Convert ETH amount to wei
      const ethAmountWei = parseEther(amount.toString());

      // Calculate minimum tokens (with 2% slippage tolerance)
      const minTokens = Math.floor(tokenAmount * 0.98 * Math.pow(10, 18)); // Assuming 18 decimals

      console.log("Initiating token swap:", {
        tokenAddress,
        ethAmount: amount,
        ethAmountWei: ethAmountWei.toString(),
        minTokens: minTokens.toString(),
        expectedTokens: tokenAmount,
      });

      // BUY process: ETH -> WETH -> Token
      // Step 1: Wrap ETH to WETH
      console.log("Step 1: Wrapping ETH to WETH...");
      const WETH_BASE = "0x4200000000000000000000000000000000000006";

      const wethABI = [
        {
          name: "deposit",
          type: "function",
          stateMutability: "payable",
          inputs: [],
          outputs: [],
        },
        {
          name: "approve",
          type: "function",
          stateMutability: "nonpayable",
          inputs: [
            { name: "spender", type: "address" },
            { name: "amount", type: "uint256" },
          ],
          outputs: [{ name: "", type: "bool" }],
        },
        {
          name: "balanceOf",
          type: "function",
          stateMutability: "view",
          inputs: [{ name: "account", type: "address" }],
          outputs: [{ name: "", type: "uint256" }],
        },
      ];

      // Check WETH balance before wrapping (optional - for debugging)
      try {
        const wethBalanceBefore = await readContract(wagmiConfig, {
          address: WETH_BASE as `0x${string}`,
          abi: wethABI,
          functionName: "balanceOf",
          args: [address],
        });
        console.log("WETH balance before wrapping:", (wethBalanceBefore as bigint).toString());
      } catch (balanceError) {
        console.log("Could not check WETH balance before wrapping:", (balanceError as Error).message);
      }

      // Wrap ETH to WETH
      const wrapTx = await writeERC20Async({
        address: WETH_BASE as `0x${string}`,
        abi: wethABI,
        functionName: "deposit",
        args: [],
        value: ethAmountWei,
      });
      console.log("ETH wrapped to WETH:", wrapTx);

      // Check WETH balance after wrapping (optional - for debugging)
      try {
        const wethBalanceAfter = await readContract(wagmiConfig, {
          address: WETH_BASE as `0x${string}`,
          abi: wethABI,
          functionName: "balanceOf",
          args: [address],
        });
        console.log("WETH balance after wrapping:", (wethBalanceAfter as bigint).toString());
      } catch (balanceError) {
        console.log("Could not check WETH balance after wrapping:", (balanceError as Error).message);
      }

      // Step 2: Approve CoinSwipe contract to spend WETH
      console.log("Step 2: Approving WETH spend...");
      const approvalTx = await writeERC20Async({
        address: WETH_BASE as `0x${string}`,
        abi: wethABI,
        functionName: "approve",
        args: [coinSwipeContract.address, ethAmountWei],
      });
      console.log("WETH approval successful:", approvalTx);

      // Step 3: Check Uniswap pair before swapping
      console.log("Step 3a: Checking Uniswap pair...");
      try {
        // Query Uniswap router to check if pair exists and get expected output
        const routerAbi = [
          {
            name: "getAmountsOut",
            type: "function",
            stateMutability: "view",
            inputs: [
              { name: "amountIn", type: "uint256" },
              { name: "path", type: "address[]" },
            ],
            outputs: [{ name: "amounts", type: "uint256[]" }],
          },
        ];

        const path = [WETH_BASE, tokenAddress];
        console.log("Checking Uniswap path:", path);

        const amountsOut = await readContract(wagmiConfig, {
          address: "0x4752ba5dbc23f44d87826276bf6fd6b1c372ad24" as `0x${string}`, // Uniswap V2 Router
          abi: routerAbi,
          functionName: "getAmountsOut",
          args: [ethAmountWei, path],
        });

        if (amountsOut && Array.isArray(amountsOut) && amountsOut.length >= 2) {
          console.log(
            "Uniswap amounts out:",
            (amountsOut as bigint[]).map(a => a.toString()),
          );
          console.log("Expected output:", ethers.formatUnits((amountsOut as bigint[])[1], 18));
        } else {
          console.log("Unexpected Uniswap response format");
        }
      } catch (uniswapError) {
        console.error("Uniswap pair check failed:", uniswapError);
        console.log("This might indicate no liquidity or invalid token pair");
      }

      // Step 3b: Call the smart contract - BUY function
      console.log("Step 3b: Swapping WETH to Token...");
      const txResult = await writeCoinSwipeAsync({
        functionName: "swapETHToToken",
        args: [
          tokenAddress as `0x${string}`, // _token
          ethAmountWei, // _ethAmount (WETH amount in wei)
          BigInt(minTokens), // _minTokens
        ],
      });

      console.log("Smart contract transaction successful:", txResult);

      // Log transaction details for debugging
      console.log("Transaction details:", {
        hash: txResult,
        tokenAddress,
        ethAmount: amount,
        minTokens: minTokens.toString(),
      });

      // Add purchase to Supabase after successful blockchain transaction
      const success = await supabaseService.addTokenPurchase(address, tokenData, tokenAmount, pricePerToken);

      if (success) {
        // Reload portfolio to reflect the purchase
        await loadUserPortfolio();
        console.log("Token purchase recorded successfully");
      } else {
        console.error("Failed to record token purchase in database");
        // Transaction was successful on blockchain, but database update failed
        // This is a non-critical error - the user still owns the tokens
      }

      return txResult;
    } catch (error: any) {
      console.error("Error handling token purchase:", error);

      // More specific error handling
      if (error.message?.includes("User rejected")) {
        console.log("User rejected the transaction");
      } else if (error.message?.includes("insufficient funds")) {
        console.log("Insufficient funds for transaction");
      } else {
        console.log("Transaction failed:", error.message);
      }

      throw error; // Re-throw to let the calling component handle the error
    }
  };

  const getTotalPortfolioValue = () => {
    return totalPortfolioValue;
  };

  const handleUpdateDefaultAmount = async (amount: number) => {
    setBuyAmount(amount);
    setHasDefaultAmount(true);

    // Update default amount in Supabase
    if (address) {
      try {
        await supabaseService.updateUserDefaultAmount(address, amount);
      } catch (error) {
        console.error("Error updating default amount:", error);
      }
    }
  };

  const handleDepositClick = () => {
    setIsDepositModalOpen(true);
  };

  const handleDepositModalClose = () => {
    setIsDepositModalOpen(false);
  };

  const handleTokenSell = async (tokenId: string, percentage: number) => {
    if (!address) {
      console.error("No wallet address available");
      throw new Error("No wallet address available");
    }

    if (!coinSwipeContract) {
      console.error("CoinSwipe contract not deployed or loading...", {
        contract: coinSwipeContract,
        isLoading: isContractLoading,
      });
      throw new Error("CoinSwipe contract not deployed or still loading. Please wait for contract to load.");
    }

    if (isContractLoading) {
      console.error("Contract still loading...");
      throw new Error("Contract is still loading. Please wait.");
    }

    if (isMining) {
      console.log("Transaction already in progress...");
      return;
    }

    try {
      console.log(
        "Available portfolio tokens:",
        portfolio.map(p => ({
          tokenId: p.tokenId,
          symbol: p.token.symbol,
          amount: p.amount,
          contractAddress: p.token.contractAddress,
        })),
      );

      // Find the token in portfolio
      const tokenToSell = portfolio.find(item => item.tokenId === tokenId);
      if (!tokenToSell) {
        console.error("Token not found in portfolio. Looking for:", tokenId);
        console.error(
          "Available tokenIds:",
          portfolio.map(p => p.tokenId),
        );
        throw new Error("Token not found in portfolio");
      }

      console.log("Found token to sell:", {
        tokenId: tokenToSell.tokenId,
        symbol: tokenToSell.token.symbol,
        amount: tokenToSell.amount,
        contractAddress: tokenToSell.token.contractAddress,
      });

      const tokenAddress = tokenToSell.token.contractAddress;
      if (!tokenAddress) {
        throw new Error("Token contract address not available");
      }

      // Check if token amount is 0 from portfolio data
      console.log("Portfolio amount:", tokenToSell.amount);

      // Also fetch actual balance from blockchain as a backup
      console.log("Fetching actual balance from blockchain...");
      const { balance: actualBalance, decimals: actualDecimals } = await fetchTokenBalance(tokenAddress);
      const actualBalanceFormatted = parseFloat(formatUnits(actualBalance, actualDecimals));

      console.log("Actual blockchain balance:", {
        raw: actualBalance.toString(),
        formatted: actualBalanceFormatted,
        decimals: actualDecimals,
      });

      // Use actual balance if portfolio data is stale
      const balanceToUse = Math.max(tokenToSell.amount, actualBalanceFormatted);

      if (balanceToUse <= 0) {
        console.error("Both portfolio and blockchain balance are 0:", {
          portfolioAmount: tokenToSell.amount,
          blockchainAmount: actualBalanceFormatted,
        });
        throw new Error(
          `You do not have any balance of this token to sell. Portfolio shows: ${tokenToSell.amount.toFixed(6)}, Blockchain shows: ${actualBalanceFormatted.toFixed(6)}. Try refreshing the portfolio or waiting a moment for the transaction to be confirmed.`,
        );
      }

      console.log("Using balance for sell calculation:", balanceToUse);

      // Get token decimals first (with fallback)
      let tokenDecimals = 18; // Default to 18
      try {
        tokenDecimals = await getTokenDecimals(tokenAddress);
      } catch (error) {
        console.warn("Could not get token decimals, using 18 as default:", error);
      }
      console.log("Token decimals:", tokenDecimals);

      // Calculate sell amount (in token units, using correct decimals)
      const sellAmount = (balanceToUse * percentage) / 100;

      // Ensure sellAmount is not 0 or too small
      if (sellAmount <= 0) {
        console.error("Calculated sell amount is 0 or negative:", sellAmount);
        throw new Error("Calculated sell amount is too small. You may not have enough tokens to sell.");
      }

      // For very small amounts, ensure we have at least 1 unit
      const minSellAmount = Math.max(sellAmount, 1 / Math.pow(10, tokenDecimals));
      const sellAmountWei = parseUnits(minSellAmount.toFixed(tokenDecimals), tokenDecimals);

      console.log("Sell amount calculation:", {
        portfolioAmount: tokenToSell.amount,
        blockchainAmount: actualBalanceFormatted,
        balanceUsed: balanceToUse,
        percentage,
        sellAmount,
        minSellAmount,
        sellAmountWei: sellAmountWei.toString(),
        tokenDecimals,
      });

      // Estimate the ETH we should receive (with 2% slippage tolerance)
      const expectedEthValue = sellAmount * tokenToSell.token.price;
      const minEthWei = parseEther((expectedEthValue * 0.98).toString());

      console.log("Initiating token sell:", {
        tokenAddress,
        sellAmount,
        sellAmountWei: sellAmountWei.toString(),
        minEthWei: minEthWei.toString(),
        percentage,
      });

      // Step 1: Approve CoinSwipe contract to spend user's tokens
      console.log("Step 1: Approving token spend...");

      const erc20ABI = [
        {
          name: "approve",
          type: "function",
          stateMutability: "nonpayable",
          inputs: [
            { name: "spender", type: "address" },
            { name: "amount", type: "uint256" },
          ],
          outputs: [{ name: "", type: "bool" }],
        },
      ];

      let approvalTx: string;
      try {
        approvalTx = (await writeERC20Async({
          address: tokenAddress as `0x${string}`,
          abi: erc20ABI,
          functionName: "approve",
          args: [coinSwipeContract.address, sellAmountWei],
        })) as string;

        console.log("Token approval successful:", approvalTx);
      } catch (approvalError) {
        console.error("Token approval failed:", approvalError);
        throw new Error(`Failed to approve token spending: ${(approvalError as Error).message}`);
      }

      // Step 2: Call the smart contract to swap tokens to WETH (which becomes ETH)
      // swapTokenToETH(address _token, uint256 _tokenAmount, uint256 _minETH)
      console.log("Step 2: Swapping tokens to WETH...");

      // Final validation before contract call
      if (sellAmountWei === 0n) {
        console.error("sellAmountWei is 0, this will cause contract to revert");
        throw new Error("Token amount to sell is 0. This should not happen - please check token balance.");
      }

      console.log("Final contract call parameters:", {
        tokenAddress,
        sellAmountWei: sellAmountWei.toString(),
        minEthWei: minEthWei.toString(),
      });

      // This will automatically use Web3Auth's embedded wallet for signing
      const swapTx = await writeCoinSwipeAsync({
        functionName: "swapTokenToETH",
        args: [
          tokenAddress as `0x${string}`, // _token
          sellAmountWei, // _tokenAmount
          minEthWei, // _minETH (minimum WETH to receive)
        ],
      });

      console.log("Token swap to ETH successful:", swapTx);

      // Step 3: Update Supabase after successful blockchain transaction
      const success = await updatePortfolioAfterSell(tokenToSell, sellAmount, expectedEthValue);

      if (success) {
        // Reload portfolio to reflect the sale
        await loadUserPortfolio();
        console.log(
          `Successfully sold ${percentage}% of ${tokenToSell.token.symbol} for ~${expectedEthValue.toFixed(4)} ETH`,
        );
      } else {
        console.error("Failed to update portfolio in database");
        // Transaction was successful on blockchain, but database update failed
        // This is a non-critical error - the user still received ETH
      }

      return { approvalTx, swapTx: swapTx as string };
    } catch (error: any) {
      console.error("Error handling token sale:", error);

      // More specific error handling
      if (error.message?.includes("User rejected")) {
        console.log("User rejected the transaction");
      } else if (error.message?.includes("insufficient allowance")) {
        console.log("Insufficient token allowance");
      } else if (error.message?.includes("insufficient balance")) {
        console.log("Insufficient token balance");
      } else {
        console.log("Token sale failed:", error.message);
      }

      throw error; // Re-throw to let the calling component handle the error
    }
  };

  // Helper function to update portfolio after successful sell
  const updatePortfolioAfterSell = async (
    tokenToSell: PortfolioItem,
    sellAmount: number,
    sellValue: number,
  ): Promise<boolean> => {
    try {
      // Get current portfolio from Supabase
      const currentPortfolio = await supabaseService.getUserPortfolio(address!);

      // Find and update the token in portfolio
      const updatedPortfolio = currentPortfolio
        .map((token: TokenObject) => {
          if (token.address === tokenToSell.token.contractAddress) {
            const newAmount = Math.max(0, (token.amount || 0) - sellAmount);
            return {
              ...token,
              amount: newAmount,
              value_eth: newAmount * token.price,
            };
          }
          return token;
        })
        .filter((token: TokenObject) => (token.amount || 0) > 0); // Remove tokens with 0 amount

      // Update portfolio in Supabase
      const { error: portfolioError } = await supabase
        .from("portfolio")
        .update({
          tokens: updatedPortfolio,
          updated_at: new Date().toISOString(),
        })
        .eq("user_address", address);

      if (portfolioError) {
        console.error("Error updating portfolio:", portfolioError);
        return false;
      }

      // Log the sell activity
      const activityToken = {
        address: tokenToSell.token.contractAddress,
        name: tokenToSell.token.name,
        symbol: tokenToSell.token.symbol,
        logo: tokenToSell.token.icon,
        price: tokenToSell.token.price,
      };

      const { error: activityError } = await supabase.from("activities").insert([
        {
          user_address: address,
          token: activityToken,
          action: "SELL",
          amount: sellValue, // Amount in ETH received
        },
      ]);

      if (activityError) {
        console.error("Error logging sell activity:", activityError);
        // This is non-critical, don't fail the whole operation
      }

      return true;
    } catch (error) {
      console.error("Error updating portfolio after sell:", error);
      return false;
    }
  };

  const renderCurrentPage = () => {
    switch (currentPage) {
      case "landing":
        return (
          <LandingPage
            onNavigate={handleNavigation}
            userBalance={0} // This will be replaced by actual wallet balance
            onUpdateDefaultAmount={handleUpdateDefaultAmount}
          />
        );

      case "trending":
        return (
          <TrendingSwipePage
            onNavigate={handleNavigation}
            onTokenPurchase={handleTokenPurchase}
            buyAmount={buyAmount}
            onUpdateDefaultAmount={handleUpdateDefaultAmount}
            hasDefaultAmount={hasDefaultAmount}
          />
        );

      case "portfolio":
        return (
          <PortfolioPage
            portfolio={portfolio}
            totalValue={getTotalPortfolioValue()}
            onDepositClick={handleDepositClick}
            onUpdateDefaultAmount={handleUpdateDefaultAmount}
            onTokenSell={handleTokenSell}
            currentDefaultAmount={buyAmount}
            onRefreshPortfolio={loadUserPortfolio}
            isLoadingPortfolio={isLoadingPortfolio}
          />
        );

      default:
        return (
          <LandingPage
            onNavigate={handleNavigation}
            userBalance={0}
            onUpdateDefaultAmount={handleUpdateDefaultAmount}
          />
        );
    }
  };

  return (
    <div className="app-container">
      <Navigation currentPage={currentPage} onNavigate={handleNavigation} isConnected={isConnected} />

      {/* Account Balance - Show only on portfolio page */}
      {isConnected && currentPage === "portfolio" && <AccountBalance onDepositClick={handleDepositClick} />}

      <main className="main-content">{renderCurrentPage()}</main>

      {/* Deposit Modal */}
      <DepositModal isOpen={isDepositModalOpen} onClose={handleDepositModalClose} />
    </div>
  );
}

export default App;
