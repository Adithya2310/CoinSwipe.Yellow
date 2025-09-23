import React, { useCallback, useEffect, useState } from "react";
import { PortfolioItemUI, supabase } from "../lib/supabase";
// Import Supabase integration
import { TokenObject, supabaseService } from "../lib/supabaseService";
import { Footer } from "./Footer";
import { Header } from "./Header";
import LandingPage from "./pages/LandingPage";
import PortfolioPage from "./pages/PortfolioPage";
import YellowTrendingSwipePage from "./pages/YellowTrendingSwipePage";
import AccountBalance from "./ui/AccountBalance";
import DepositModal from "./ui/DepositModal";
// Import CoinSwipe components
import Navigation from "./ui/Navigation";
// Import Yellow SDK components
import { useYellowCoinSwipeIntegration } from "./yellow/YellowCoinSwipeIntegration";
import { useYellowBalance } from "./yellow/YellowSDKProvider";
import { useYellowWebSocket } from "./yellow/YellowWebSocket";
import { useWeb3AuthConnect } from "@web3auth/modal/react";
import { formatUnits } from "viem";
import { useAccount } from "wagmi";
import { useInitializeNativeCurrencyPrice } from "~~/hooks/scaffold-eth";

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

function YellowApp() {
  // Initialize native currency price (scaffold-eth requirement)
  useInitializeNativeCurrencyPrice();

  const { isConnected } = useWeb3AuthConnect();
  const { address } = useAccount();

  // Yellow SDK integration - replaces traditional wagmi hooks
  const { buyToken, sellToken, getTokenBalance, isProcessing, isReady, activeChannels } =
    useYellowCoinSwipeIntegration();

  const { balance: yellowBalance, refetch: refetchBalance } = useYellowBalance();
  console.log("Yellow balance:", yellowBalance, "refetch:", refetchBalance); // Use variables
  const { isConnected: wsConnected } = useYellowWebSocket();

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

  // Get token decimals helper (simplified for Yellow SDK)
  const getTokenDecimals = async (): Promise<number> => {
    // Yellow SDK handles decimals automatically, return default
    return 18;
  };

  // Fetch actual token balance using Yellow SDK
  const fetchTokenBalance = useCallback(
    async (tokenAddress: string): Promise<{ balance: bigint; decimals: number }> => {
      try {
        if (!address) return { balance: 0n, decimals: 18 };

        // Use Yellow SDK to get balance
        const balance = await getTokenBalance(tokenAddress);
        const decimals = await getTokenDecimals();

        return { balance, decimals };
      } catch (error) {
        console.error(`Error fetching balance for token ${tokenAddress}:`, error);
        return { balance: 0n, decimals: 18 };
      }
    },
    [address, getTokenBalance],
  );

  // Load user portfolio with Yellow SDK balance integration
  const loadUserPortfolio = useCallback(async () => {
    if (!address) return;

    setIsLoadingPortfolio(true);
    try {
      console.log("🟡 Loading portfolio with Yellow SDK integration...");

      // Get historical portfolio data from Supabase
      const portfolioData = await supabaseService.getUserPortfolio(address);

      // Fetch actual balances using Yellow SDK for each token
      const portfolioWithBalances = await Promise.all(
        portfolioData.map(async (token: any) => {
          const { balance: actualBalance, decimals } = await fetchTokenBalance(token.address);

          // Convert balance to readable format using correct decimals
          const balanceInEth = parseFloat(formatUnits(actualBalance, decimals));

          // Calculate current value based on token price (price is in ETH per token)
          const currentValue = balanceInEth * (token.price || 0);

          console.log(`🟡 Token ${token.symbol} (${token.address}):`, {
            rawBalance: actualBalance.toString(),
            decimals,
            formattedBalance: balanceInEth,
            price: token.price,
            value: currentValue,
          });

          return {
            ...token,
            amount: balanceInEth, // Actual balance from Yellow SDK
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

      console.log("🟡 Portfolio loaded with Yellow SDK balances:", {
        historicalTokens: portfolioData.length,
        tokensWithBalances: portfolioWithBalances.length,
        totalValue: totalValue.toFixed(6) + " ETH",
        yellowSDKReady: isReady,
        activeChannels,
      });
    } catch (error) {
      console.error("Error loading portfolio:", error);
    } finally {
      setIsLoadingPortfolio(false);
    }
  }, [address, isReady, activeChannels, fetchTokenBalance]);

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

  // Load portfolio data when user connects and Yellow SDK is ready
  useEffect(() => {
    if (isConnected && address && isReady) {
      loadUserPortfolio();
      loadUserSettings();
    } else {
      // Reset portfolio when disconnected
      setPortfolio([]);
      setTotalPortfolioValue(0);
      setBuyAmount(defaultBuyAmount);
    }
  }, [isConnected, address, isReady, loadUserPortfolio, loadUserSettings]);

  const handleNavigation = (page: string) => {
    setCurrentPage(page);
  };

  // Yellow SDK token purchase - replaces traditional multi-step process
  const handleTokenPurchase = async (token: any, amount: number) => {
    if (!address) {
      console.error("No wallet address available");
      throw new Error("No wallet address available");
    }

    if (!isReady) {
      console.error("Yellow SDK not ready...", {
        isReady,
        wsConnected,
        activeChannels,
      });
      throw new Error("Yellow SDK not ready. Please wait for connection to establish.");
    }

    if (isProcessing) {
      console.log("Yellow SDK transaction already in progress...");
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

      console.log("🟡 Yellow SDK token purchase:", {
        tokenData,
        tokenAddress,
        tokenName: tokenData.name,
        tokenSymbol: tokenData.symbol,
        amount,
        expectedTokens: tokenAmount,
      });

      // Execute purchase through Yellow SDK (single instant transaction)
      const txResult = await buyToken({
        tokenAddress: tokenAddress,
        amount: amount,
        slippageTolerance: 2, // 2% slippage tolerance
      });

      console.log("🟡 Yellow SDK purchase successful:", txResult);

      // Add purchase to Supabase after successful Yellow SDK transaction
      const success = await supabaseService.addTokenPurchase(address, tokenData, tokenAmount, pricePerToken);

      if (success) {
        // Reload portfolio to reflect the purchase
        await loadUserPortfolio();
        console.log("🟡 Token purchase recorded successfully");
      } else {
        console.error("Failed to record token purchase in database");
        // Transaction was successful on Yellow SDK, but database update failed
        // This is a non-critical error - the user still owns the tokens
      }

      return txResult;
    } catch (error: any) {
      console.error("🔴 Error handling Yellow SDK token purchase:", error);

      // More specific error handling for Yellow SDK
      if (error.message?.includes("User rejected")) {
        console.log("User rejected the transaction");
      } else if (error.message?.includes("insufficient funds")) {
        console.log("Insufficient funds for transaction");
      } else if (error.message?.includes("not ready")) {
        console.log("Yellow SDK not ready for transactions");
      } else {
        console.log("Yellow SDK transaction failed:", error.message);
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

  // Yellow SDK token sell - replaces traditional multi-step process
  const handleTokenSell = async (tokenId: string, percentage: number) => {
    if (!address) {
      console.error("No wallet address available");
      throw new Error("No wallet address available");
    }

    if (!isReady) {
      console.error("Yellow SDK not ready...", {
        isReady,
        wsConnected,
        activeChannels,
      });
      throw new Error("Yellow SDK not ready. Please wait for connection to establish.");
    }

    if (isProcessing) {
      console.log("Yellow SDK transaction already in progress...");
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

      // Also fetch actual balance from Yellow SDK as a backup
      console.log("🟡 Fetching actual balance from Yellow SDK...");
      const { balance: actualBalance, decimals: actualDecimals } = await fetchTokenBalance(tokenAddress);
      const actualBalanceFormatted = parseFloat(formatUnits(actualBalance, actualDecimals));

      console.log("🟡 Actual Yellow SDK balance:", {
        raw: actualBalance.toString(),
        formatted: actualBalanceFormatted,
        decimals: actualDecimals,
      });

      // Use actual balance if portfolio data is stale
      const balanceToUse = Math.max(tokenToSell.amount, actualBalanceFormatted);

      if (balanceToUse <= 0) {
        console.error("Both portfolio and Yellow SDK balance are 0:", {
          portfolioAmount: tokenToSell.amount,
          yellowSDKAmount: actualBalanceFormatted,
        });
        throw new Error(
          `You do not have any balance of this token to sell. Portfolio shows: ${tokenToSell.amount.toFixed(6)}, Yellow SDK shows: ${actualBalanceFormatted.toFixed(6)}. Try refreshing the portfolio.`,
        );
      }

      console.log("🟡 Using balance for sell calculation:", balanceToUse);

      // Calculate sell amount
      const sellAmount = (balanceToUse * percentage) / 100;

      // Ensure sellAmount is not 0 or too small
      if (sellAmount <= 0) {
        console.error("Calculated sell amount is 0 or negative:", sellAmount);
        throw new Error("Calculated sell amount is too small. You may not have enough tokens to sell.");
      }

      console.log("🟡 Yellow SDK sell calculation:", {
        portfolioAmount: tokenToSell.amount,
        yellowSDKAmount: actualBalanceFormatted,
        balanceUsed: balanceToUse,
        percentage,
        sellAmount,
      });

      // Execute sell through Yellow SDK (single instant transaction)
      const sellResult = await sellToken({
        tokenAddress: tokenAddress,
        amount: sellAmount,
        percentage: percentage,
        slippageTolerance: 2, // 2% slippage tolerance
      });

      console.log("🟡 Yellow SDK sell completed:", sellResult);

      // Update Supabase after successful Yellow SDK transaction
      const success = await updatePortfolioAfterSell(tokenToSell, sellAmount, sellAmount * tokenToSell.token.price);

      if (success) {
        // Reload portfolio to reflect the sale
        await loadUserPortfolio();
        console.log(`🟡 Successfully sold ${percentage}% of ${tokenToSell.token.symbol}`);
      } else {
        console.error("Failed to update portfolio in database");
        // Transaction was successful on Yellow SDK, but database update failed
        // This is a non-critical error - the user still received ETH
      }

      return sellResult;
    } catch (error: any) {
      console.error("🔴 Error handling Yellow SDK token sale:", error);

      // More specific error handling for Yellow SDK
      if (error.message?.includes("User rejected")) {
        console.log("User rejected the transaction");
      } else if (error.message?.includes("insufficient balance")) {
        console.log("Insufficient token balance");
      } else if (error.message?.includes("not ready")) {
        console.log("Yellow SDK not ready for transactions");
      } else {
        console.log("Yellow SDK sell failed:", error.message);
      }

      throw error; // Re-throw to let the calling component handle the error
    }
  };

  // Helper function to update portfolio after successful sell (unchanged)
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
          <YellowTrendingSwipePage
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
    <>
      <div className={`flex flex-col min-h-screen`}>
        <Header />
        <main className="relative flex flex-col flex-1">
          <div className="app-container">
            <Navigation currentPage={currentPage} onNavigate={handleNavigation} isConnected={isConnected} />

            {/* Account Balance - Show only on portfolio page */}
            {isConnected && currentPage === "portfolio" && <AccountBalance onDepositClick={handleDepositClick} />}

            {/* Yellow SDK Status Indicator */}
            {isConnected && (
              <div className="fixed bottom-4 right-4 z-50">
                <div
                  className={`px-3 py-2 rounded-full text-sm font-medium ${
                    isReady && wsConnected
                      ? "bg-green-100 text-green-800 border border-green-200"
                      : "bg-yellow-100 text-yellow-800 border border-yellow-200"
                  }`}
                >
                  🟡 Yellow SDK: {isReady && wsConnected ? "Ready" : "Connecting..."}
                  {activeChannels > 0 && ` (${activeChannels} channels)`}
                </div>
              </div>
            )}

            <div className="main-content">{renderCurrentPage()}</div>

            {/* Deposit Modal */}
            <DepositModal isOpen={isDepositModalOpen} onClose={handleDepositModalClose} />
          </div>
        </main>
        <Footer />
      </div>
    </>
  );
}

export default YellowApp;
