"use client";

import React, { useState } from 'react';
import { useWeb3AuthConnect, useWeb3AuthUser } from "@web3auth/modal/react";

interface LandingPageProps {
  onNavigate: (page: string) => void;
  userBalance: number;
  onUpdateDefaultAmount: (amount: number) => void;
}

const LandingPage: React.FC<LandingPageProps> = ({ onNavigate, userBalance, onUpdateDefaultAmount }) => {
  const { connect, isConnected, loading: connectLoading, error: connectError } = useWeb3AuthConnect();
  const { userInfo } = useWeb3AuthUser();
  const [buyAmount, setBuyAmount] = useState(0.01);

  const handleLogin = () => {
    connect();
  };

  const handleSetAmount = () => {
    onUpdateDefaultAmount(buyAmount);
    onNavigate('trending');
  };

  return (
    <div className="landing-page">
      {/* Hero Section */}
      <h1 className="hero-title">
        Discover Crypto Like Never Before With CoinSwipe
      </h1>
      <p className="hero-subtitle">
        Powered by Yellow SDK for instant, low-cost trading on Base Network. 
        Experience lightning-fast swaps with state channel technology.
      </p>

      {/* Login/Settings Card */}
      <div className="login-card">
        {!isConnected ? (
          <>
            <button
              className="login-btn"
              onClick={handleLogin}
              disabled={connectLoading}
            >
              {connectLoading ? (
                <>Connecting...</>
              ) : (
                <>Connect Wallet</>
              )}
            </button>
            {connectError && (
              <div className="error">{connectError.message}</div>
            )}
          </>
        ) : (
          <div className="amount-input-section">
            <div className="auth-status">✓ Connected to Yellow Network on Base</div>
            <label className="amount-label">
              Default Buy Amount (In Dollars)
            </label>
            <input
              type="number"
              className="amount-input"
              value={buyAmount}
              onChange={(e) => setBuyAmount(parseFloat(e.target.value) || 0)}
              placeholder="0.1"
              step="0.01"
              min="0.01"
            />
            <button className="set-amount-btn" onClick={handleSetAmount}>
              Start Trading
            </button>
          </div>
        )}
      </div>

      {/* Feature Cards */}
      <div className="features-grid">
        <div className="feature-card">
          <div className="feature-icon">⚡</div>
          <h3 className="feature-title">Instant Swaps</h3>
          <p className="feature-description">
            Execute trades in milliseconds using Yellow SDK's state channel technology.
          </p>
        </div>

        <div className="feature-card">
          <div className="feature-icon">💰</div>
          <h3 className="feature-title">Ultra-Low Fees</h3>
          <p className="feature-description">
            Save up to 90% on gas costs with off-chain execution and on-chain finality.
          </p>
        </div>

        <div className="feature-card">
          <div className="feature-icon">🔒</div>
          <h3 className="feature-title">Secure & Trustless</h3>
          <p className="feature-description">
            Built on Yellow Network's Nitrolite Protocol for maximum security and transparency.
          </p>
        </div>
      </div>
    </div>
  );
};

export default LandingPage;