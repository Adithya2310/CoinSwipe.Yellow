"use client";

import React, { useState } from "react";
import { formatUnits } from "viem";
import { useAccount, useBalance } from "wagmi";

interface DefaultAmountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSetAmount: (amount: number) => void;
  currentAmount?: number;
}

const DefaultAmountModal: React.FC<DefaultAmountModalProps> = ({
  isOpen,
  onClose,
  onSetAmount,
  currentAmount = 1.0,
}) => {
  const [buyAmount, setBuyAmount] = useState(currentAmount);
  const { address } = useAccount();
  const { data: balance, isLoading: balanceLoading } = useBalance({ address });

  const handleSetAmount = () => {
    if (buyAmount > 0) {
      onSetAmount(buyAmount);
      onClose();
    }
  };

  const formatWalletBalance = () => {
    if (balanceLoading) return "Loading...";
    if (!balance) return "0.00 ETH";

    const balanceValue = parseFloat(formatUnits(balance.value, balance.decimals));
    return `${balanceValue.toFixed(4)} ETH`;
  };

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content yellow-modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Set Default Buy Amount</h2>
          <button className="modal-close-btn" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="modal-body">
          <div className="balance-display yellow-balance">
            <span className="balance-label">WALLET BALANCE</span>
            <span className="balance-value">{formatWalletBalance()}</span>
          </div>

          <div className="amount-input-section">
            <label className="input-label">Default Buy Amount (ETH)</label>
            <div className="input-wrapper">
              <span className="currency-prefix">$</span>
              <input
                type="number"
                className="amount-input-modal yellow-input"
                value={buyAmount}
                onChange={e => setBuyAmount(parseFloat(e.target.value) || 0)}
                placeholder="1.00"
                step="0.01"
                min="0.01"
                max="1000"
              />
            </div>
          </div>

          <div className="amount-presets">
            {[0.5, 1.0, 5.0, 10.0].map(amount => (
              <button
                key={amount}
                className={`preset-btn yellow-preset ${buyAmount === amount ? "active" : ""}`}
                onClick={() => setBuyAmount(amount)}
              >
                ${amount.toFixed(amount < 1 ? 2 : 0)}
              </button>
            ))}
          </div>
        </div>
        <div className="modal-footer">
          <button className="modal-btn primary yellow-btn mt-1" onClick={handleSetAmount} disabled={buyAmount <= 0}>
            Save Amount
          </button>
        </div>
      </div>
    </div>
  );
};

export default DefaultAmountModal;
