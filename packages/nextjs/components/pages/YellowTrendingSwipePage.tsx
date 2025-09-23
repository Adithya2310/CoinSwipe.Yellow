"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useAccount, useBalance } from 'wagmi';
import { formatUnits } from 'viem';
import { yellowRealTimeService, YellowToken, YellowPriceUpdate } from '../services/yellowRealTimeService';
import { useYellowCoinSwipeIntegration, YellowCoinSwipeStatus, YellowPerformanceComparison } from '../yellow/YellowCoinSwipeIntegration';
import { useYellowWebSocket, useYellowPrices } from '../yellow/YellowWebSocket';
import { YellowConnectionStatus } from '../yellow/YellowWebSocket';

interface YellowTrendingSwipePageProps {
  onNavigate: (page: string) => void;
  onTokenPurchase: (token: any, amount: number) => void;
  buyAmount: number;
  onUpdateDefaultAmount: (amount: number) => void;
  hasDefaultAmount?: boolean;
}

const YellowTrendingSwipePage: React.FC<YellowTrendingSwipePageProps> = ({ 
  onNavigate, 
  onTokenPurchase, 
  buyAmount, 
  onUpdateDefaultAmount, 
  hasDefaultAmount = true 
}) => {
  // Wallet integration
  const { address } = useAccount();
  const { data: balance, isLoading: balanceLoading } = useBalance({ address });
  
  // Yellow SDK integration
  const { isReady, isProcessing, activeChannels, wsConnected } = useYellowCoinSwipeIntegration();
  const { isConnected: yellowConnected } = useYellowWebSocket();
  const { prices, isConnected: pricesConnected } = useYellowPrices([]);
  
  // State management
  const [currentToken, setCurrentToken] = useState<any>(null);
  const [nextToken, setNextToken] = useState<any>(null); // Preload next token
  const [loading, setLoading] = useState(true);
  const [swipeLoading, setSwipeLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [showCopyToast, setShowCopyToast] = useState(false);
  
  // Touch/Swipe state
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [currentX, setCurrentX] = useState(0);
  const [cardOffset, setCardOffset] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);

  // Refs for cleanup and current subscription tracking
  const priceUpdateUnsubscribe = useRef<(() => void) | null>(null);
  const currentSubscribedToken = useRef<string | null>(null);
  const isSubscriptionActive = useRef<boolean>(false);

  // Initialize Yellow service and load first token
  useEffect(() => {
    const initializeYellowService = async () => {
      try {
        setLoading(true);
        setError(null);
        
        console.log('🟡 Initializing Yellow Network service...');
        
        // Initialize Yellow Network connection
        await yellowRealTimeService.initializeConnection();
        
        // Fetch trending tokens from Yellow Network
        await yellowRealTimeService.fetchTrendingTokens();
        
        // Load first token
        const firstToken = yellowRealTimeService.getNextToken();
        if (firstToken) {
          const uiToken = yellowRealTimeService.transformTokenForUI(firstToken);
          setCurrentToken(uiToken);
          console.log('🟡 Loaded first token:', uiToken.symbol);
          
          // Subscribe to price updates
          subscribeToTokenUpdates(firstToken.address);
          
          // Preload next token
          const preloadToken = yellowRealTimeService.getNextToken();
          if (preloadToken) {
            setNextToken(yellowRealTimeService.transformTokenForUI(preloadToken));
          }
        } else {
          setError('No trending tokens available from Yellow Network');
        }
        
      } catch (err) {
        console.error('🔴 Failed to initialize Yellow Network service:', err);
        setError('Failed to connect to Yellow Network. Please check your connection.');
      } finally {
        setLoading(false);
      }
    };

    // Only initialize if Yellow SDK is ready
    if (isReady) {
      initializeYellowService();
    }
  }, [isReady]);

  // Subscribe to Yellow Network price updates for a token
  const subscribeToTokenUpdates = (tokenAddress: string) => {
    // Clean up previous subscription
    if (priceUpdateUnsubscribe.current) {
      priceUpdateUnsubscribe.current();
      priceUpdateUnsubscribe.current = null;
    }

    if (currentSubscribedToken.current) {
      yellowRealTimeService.unsubscribeFromToken(currentSubscribedToken.current);
    }

    // Subscribe to new token
    console.log('🟡 Subscribing to Yellow Network updates for:', tokenAddress);
    yellowRealTimeService.subscribeToToken(tokenAddress);
    currentSubscribedToken.current = tokenAddress;
    isSubscriptionActive.current = true;

    // Listen for price updates
    priceUpdateUnsubscribe.current = yellowRealTimeService.onPriceUpdate((update: YellowPriceUpdate) => {
      if (update.tokenAddress === tokenAddress && currentToken) {
        console.log('🟡 Received Yellow Network price update:', update);
        
        // Update current token with new price data
        setCurrentToken((prevToken: any) => ({
          ...prevToken,
          price: parseFloat(update.priceUsd),
          priceChange24h: update.priceChange24h,
          volume24h: update.volume24h,
          liquidity: update.liquidity,
          lastUpdated: update.timestamp
        }));
      }
    });
  };

  // Handle swipe left (skip token)
  const handleSwipeLeft = async () => {
    if (swipeLoading || isProcessing) return;
    
    console.log('👈 Swipe left - skipping token:', currentToken?.symbol);
    await loadNextToken();
  };

  // Handle swipe right (buy token) - Yellow SDK instant purchase
  const handleSwipeRight = async () => {
    if (swipeLoading || isProcessing || !currentToken) return;
    
    console.log('👉 Swipe right - buying token:', currentToken.symbol);
    
    try {
      setSwipeLoading(true);
      
      // Show immediate feedback for Yellow SDK
      showToastMessage(`🟡 Processing instant purchase of ${currentToken.symbol}...`, 'info');
      
      // Call the Yellow SDK purchase function
      await onTokenPurchase(currentToken, buyAmount);
      
      // Show success message
      showToastMessage(`🟡 Instantly purchased ${buyAmount} ETH worth of ${currentToken.symbol}!`, 'success');
      
      // Load next token
      await loadNextToken();
      
    } catch (error: any) {
      console.error('🔴 Yellow SDK purchase failed:', error);
      showToastMessage(`Failed to purchase ${currentToken.symbol}: ${error.message}`, 'error');
    } finally {
      setSwipeLoading(false);
    }
  };

  // Load next token from Yellow Network
  const loadNextToken = async () => {
    try {
      console.log('🟡 Loading next token from Yellow Network...');
      
      // Use preloaded token if available
      if (nextToken) {
        setCurrentToken(nextToken);
        console.log('🟡 Using preloaded token:', nextToken.symbol);
        
        // Subscribe to updates for new token
        subscribeToTokenUpdates(nextToken.contractAddress);
        
        // Preload next token
        const preloadToken = yellowRealTimeService.getNextToken();
        if (preloadToken) {
          setNextToken(yellowRealTimeService.transformTokenForUI(preloadToken));
        } else {
          setNextToken(null);
        }
      } else {
        // Fallback: get next token directly
        const token = yellowRealTimeService.getNextToken();
        if (token) {
          const uiToken = yellowRealTimeService.transformTokenForUI(token);
          setCurrentToken(uiToken);
          subscribeToTokenUpdates(token.address);
          console.log('🟡 Loaded next token:', uiToken.symbol);
        } else {
          console.warn('🟡 No more tokens available, refreshing...');
          await yellowRealTimeService.refreshTokens();
          const refreshedToken = yellowRealTimeService.getNextToken();
          if (refreshedToken) {
            const uiToken = yellowRealTimeService.transformTokenForUI(refreshedToken);
            setCurrentToken(uiToken);
            subscribeToTokenUpdates(refreshedToken.address);
          }
        }
      }
    } catch (error) {
      console.error('🔴 Error loading next token:', error);
      setError('Failed to load next token from Yellow Network');
    }
  };

  // Show toast message
  const showToastMessage = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToastMessage(message);
    setShowToast(true);
    setTimeout(() => {
      setShowToast(false);
    }, type === 'success' ? 4000 : 3000);
  };

  // Copy contract address
  const copyContractAddress = async () => {
    if (!currentToken?.contractAddress) return;
    
    try {
      await navigator.clipboard.writeText(currentToken.contractAddress);
      setShowCopyToast(true);
      setTimeout(() => setShowCopyToast(false), 2000);
    } catch (error) {
      console.error('Failed to copy address:', error);
    }
  };

  // Touch event handlers for swipe gestures
  const handleTouchStart = (e: React.TouchEvent) => {
    if (swipeLoading || isProcessing) return;
    setIsDragging(true);
    setStartX(e.touches[0].clientX);
    setCurrentX(e.touches[0].clientX);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging || swipeLoading || isProcessing) return;
    const touchX = e.touches[0].clientX;
    setCurrentX(touchX);
    const offset = touchX - startX;
    setCardOffset(offset);
  };

  const handleTouchEnd = () => {
    if (!isDragging || swipeLoading || isProcessing) return;
    setIsDragging(false);
    
    const offset = currentX - startX;
    const threshold = 100; // Minimum swipe distance
    
    if (Math.abs(offset) > threshold) {
      if (offset > 0) {
        handleSwipeRight(); // Swipe right = buy
      } else {
        handleSwipeLeft(); // Swipe left = skip
      }
    }
    
    // Reset card position
    setCardOffset(0);
  };

  // Mouse event handlers (for desktop)
  const handleMouseDown = (e: React.MouseEvent) => {
    if (swipeLoading || isProcessing) return;
    setIsDragging(true);
    setStartX(e.clientX);
    setCurrentX(e.clientX);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || swipeLoading || isProcessing) return;
    setCurrentX(e.clientX);
    const offset = e.clientX - startX;
    setCardOffset(offset);
  };

  const handleMouseUp = () => {
    if (!isDragging || swipeLoading || isProcessing) return;
    setIsDragging(false);
    
    const offset = currentX - startX;
    const threshold = 100;
    
    if (Math.abs(offset) > threshold) {
      if (offset > 0) {
        handleSwipeRight();
      } else {
        handleSwipeLeft();
      }
    }
    
    setCardOffset(0);
  };

  // Cleanup subscriptions on unmount
  useEffect(() => {
    return () => {
      if (priceUpdateUnsubscribe.current) {
        priceUpdateUnsubscribe.current();
      }
      if (currentSubscribedToken.current) {
        yellowRealTimeService.unsubscribeFromToken(currentSubscribedToken.current);
      }
      yellowRealTimeService.disconnect();
    };
  }, []);

  // Format price display
  const formatPrice = (price: number): string => {
    if (price < 0.01) {
      return price.toExponential(2);
    }
    return price.toLocaleString(undefined, { 
      minimumFractionDigits: 2, 
      maximumFractionDigits: 6 
    });
  };

  // Format percentage change
  const formatPercentage = (change: number): string => {
    const sign = change >= 0 ? '+' : '';
    return `${sign}${change.toFixed(2)}%`;
  };

  // Get trust level color
  const getTrustColor = (level: string): string => {
    switch (level) {
      case 'high': return 'text-green-600 bg-green-100';
      case 'medium': return 'text-yellow-600 bg-yellow-100';
      case 'low': return 'text-red-600 bg-red-100';
      default: return 'text-gray-600 bg-gray-100';
    }
  };

  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-yellow-500 mx-auto mb-4"></div>
          <h2 className="text-xl font-semibold text-gray-700 mb-2">🟡 Connecting to Yellow Network</h2>
          <p className="text-gray-600">Loading trending tokens with state channel support...</p>
          <div className="mt-4 space-y-2">
            <div className={`text-sm px-3 py-1 rounded-full ${isReady ? 'text-green-700 bg-green-100' : 'text-yellow-700 bg-yellow-100'}`}>
              Yellow SDK: {isReady ? 'Ready' : 'Initializing...'}
            </div>
            <div className={`text-sm px-3 py-1 rounded-full ${wsConnected ? 'text-green-700 bg-green-100' : 'text-yellow-700 bg-yellow-100'}`}>
              WebSocket: {wsConnected ? 'Connected' : 'Connecting...'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center">
        <div className="text-center max-w-md mx-auto p-6">
          <div className="text-red-500 text-6xl mb-4">⚠️</div>
          <h2 className="text-xl font-semibold text-gray-800 mb-2">Connection Error</h2>
          <p className="text-gray-600 mb-6">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="bg-yellow-500 hover:bg-yellow-600 text-white px-6 py-2 rounded-lg font-medium"
          >
            🟡 Retry Yellow Network Connection
          </button>
        </div>
      </div>
    );
  }

  // No token state
  if (!currentToken) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center">
        <div className="text-center">
          <div className="text-gray-400 text-6xl mb-4">🪙</div>
          <h2 className="text-xl font-semibold text-gray-700 mb-2">No Tokens Available</h2>
          <p className="text-gray-600">No trending tokens found on Yellow Network</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
      {/* Header */}
      <div className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-md mx-auto px-4 py-3">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-bold text-gray-900">🟡 Yellow Trending</h1>
              <p className="text-sm text-gray-600">Instant state channel trading</p>
            </div>
            <div className="text-right">
              <div className="text-sm font-medium text-gray-900">
                {buyAmount} ETH
              </div>
              <div className="text-xs text-gray-500">per swipe</div>
            </div>
          </div>
        </div>
      </div>

      {/* Yellow SDK Status */}
      <div className="max-w-md mx-auto px-4 py-2">
        <YellowConnectionStatus />
      </div>

      {/* Main Content */}
      <div className="max-w-md mx-auto px-4 py-6">
        {/* Token Card */}
        <div className="relative mb-6">
          <div
            ref={cardRef}
            className={`bg-white rounded-2xl shadow-lg p-6 transform transition-transform duration-200 ${
              isDragging ? '' : 'hover:scale-105'
            }`}
            style={{
              transform: `translateX(${cardOffset}px) ${isDragging ? 'rotate(' + (cardOffset * 0.1) + 'deg)' : ''}`,
              opacity: isDragging ? Math.max(0.7, 1 - Math.abs(cardOffset) * 0.002) : 1
            }}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
          >
            {/* Token Header */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-3">
                {currentToken.imageUrl ? (
                  <img src={currentToken.imageUrl} alt={currentToken.symbol} className="w-12 h-12 rounded-full" />
                ) : (
                  <div className="w-12 h-12 rounded-full flex items-center justify-center text-2xl" style={{ backgroundColor: currentToken.color + '20' }}>
                    {currentToken.icon}
                  </div>
                )}
                <div>
                  <h2 className="text-xl font-bold text-gray-900">{currentToken.symbol}</h2>
                  <p className="text-sm text-gray-600">{currentToken.name}</p>
                </div>
              </div>
              <div className={`px-2 py-1 rounded-full text-xs font-medium ${getTrustColor(currentToken.trustLevel)}`}>
                {currentToken.trustLevel.toUpperCase()}
              </div>
            </div>

            {/* Price Info */}
            <div className="mb-4">
              <div className="flex items-baseline space-x-2">
                <span className="text-2xl font-bold text-gray-900">
                  ${formatPrice(currentToken.price)}
                </span>
                <span className={`text-sm font-medium ${
                  currentToken.priceChange24h >= 0 ? 'text-green-600' : 'text-red-600'
                }`}>
                  {formatPercentage(currentToken.priceChange24h)}
                </span>
              </div>
              {currentToken.lastUpdated && (
                <p className="text-xs text-gray-500 mt-1">
                  🟡 Live via Yellow Network • {new Date(currentToken.lastUpdated).toLocaleTimeString()}
                </p>
              )}
            </div>

            {/* Yellow Network Metrics */}
            {currentToken.yellowMetrics && (
              <div className="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                <h3 className="text-sm font-semibold text-yellow-800 mb-2">⚡ Yellow Network Stats</h3>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-yellow-700">Active Channels:</span>
                    <span className="font-medium ml-1">{currentToken.yellowMetrics.channelCount}</span>
                  </div>
                  <div>
                    <span className="text-yellow-700">Avg Speed:</span>
                    <span className="font-medium ml-1">{currentToken.avgTransactionTime}s</span>
                  </div>
                </div>
              </div>
            )}

            {/* Token Stats */}
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <p className="text-xs text-gray-500">Liquidity</p>
                <p className="text-sm font-semibold text-gray-900">
                  ${(currentToken.liquidity / 1000000).toFixed(1)}M
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Market Cap</p>
                <p className="text-sm font-semibold text-gray-900">
                  ${(currentToken.marketCap / 1000000).toFixed(1)}M
                </p>
              </div>
            </div>

            {/* Contract Address */}
            <div className="mb-6">
              <button
                onClick={copyContractAddress}
                className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono text-gray-700 hover:bg-gray-100 transition-colors"
              >
                📋 {currentToken.contractAddress?.slice(0, 6)}...{currentToken.contractAddress?.slice(-4)}
              </button>
            </div>

            {/* Swipe Actions */}
            <div className="flex space-x-4">
              <button
                onClick={handleSwipeLeft}
                disabled={swipeLoading || isProcessing}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 py-3 px-4 rounded-xl font-medium transition-colors disabled:opacity-50"
              >
                👈 Skip
              </button>
              <button
                onClick={handleSwipeRight}
                disabled={swipeLoading || isProcessing}
                className="flex-1 bg-gradient-to-r from-yellow-500 to-orange-500 hover:from-yellow-600 hover:to-orange-600 text-white py-3 px-4 rounded-xl font-medium transition-colors disabled:opacity-50"
              >
                {swipeLoading || isProcessing ? '⏳ Processing...' : '🟡 Buy Instantly'}
              </button>
            </div>
          </div>

          {/* Swipe indicators */}
          {isDragging && (
            <>
              <div className={`absolute top-1/2 left-4 transform -translate-y-1/2 transition-opacity ${
                cardOffset > 50 ? 'opacity-100' : 'opacity-30'
              }`}>
                <div className="bg-green-500 text-white px-3 py-1 rounded-full text-sm font-medium">
                  🟡 BUY
                </div>
              </div>
              <div className={`absolute top-1/2 right-4 transform -translate-y-1/2 transition-opacity ${
                cardOffset < -50 ? 'opacity-100' : 'opacity-30'
              }`}>
                <div className="bg-gray-500 text-white px-3 py-1 rounded-full text-sm font-medium">
                  SKIP
                </div>
              </div>
            </>
          )}
        </div>

        {/* Instructions */}
        <div className="text-center text-gray-600 text-sm mb-6">
          <p>👈 Swipe left to skip • Swipe right to buy instantly 👉</p>
          <p className="mt-1">🟡 Powered by Yellow Network state channels</p>
        </div>

        {/* Performance Comparison */}
        <div className="mb-6">
          <YellowPerformanceComparison />
        </div>

        {/* Yellow SDK Status */}
        <div className="mb-6">
          <YellowCoinSwipeStatus />
        </div>

        {/* Portfolio Button */}
        <button
          onClick={() => onNavigate('portfolio')}
          className="w-full bg-blue-500 hover:bg-blue-600 text-white py-3 px-4 rounded-xl font-medium transition-colors"
        >
          📊 View Portfolio
        </button>
      </div>

      {/* Toast Messages */}
      {showToast && (
        <div className="fixed top-4 left-1/2 transform -translate-x-1/2 z-50">
          <div className="bg-white border border-gray-200 rounded-lg shadow-lg px-4 py-3 max-w-sm">
            <p className="text-sm text-gray-800">{toastMessage}</p>
          </div>
        </div>
      )}

      {showCopyToast && (
        <div className="fixed top-4 left-1/2 transform -translate-x-1/2 z-50">
          <div className="bg-green-500 text-white rounded-lg shadow-lg px-4 py-2">
            <p className="text-sm">📋 Address copied!</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default YellowTrendingSwipePage;

