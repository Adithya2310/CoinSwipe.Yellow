-- Create portfolio schema without RLS rules
-- This migration creates all tables for the CoinSwipe application without Row Level Security

-- Create users table to store wallet addresses and settings
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_address TEXT NOT NULL UNIQUE,
    default_amount NUMERIC NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

COMMENT ON TABLE users IS 'Stores user wallet addresses and their settings';
COMMENT ON COLUMN users.wallet_address IS 'User wallet address from Web3Auth';
COMMENT ON COLUMN users.default_amount IS 'Default amount for token purchases - NULL until user explicitly sets it';

-- Create tokens table to store token information
CREATE TABLE tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_address TEXT NOT NULL UNIQUE,
    pair_address TEXT,
    name TEXT NOT NULL,
    symbol TEXT NOT NULL,
    icon_url TEXT,
    color TEXT DEFAULT '#6366f1',
    current_price NUMERIC,
    price_change_24h NUMERIC,
    liquidity_usd NUMERIC,
    market_cap NUMERIC,
    fdv NUMERIC,
    trust_level TEXT DEFAULT 'medium' CHECK (trust_level IN ('high', 'medium', 'low')),
    chain TEXT DEFAULT 'base',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

COMMENT ON TABLE tokens IS 'Stores token information from Base network';
COMMENT ON COLUMN tokens.contract_address IS 'Token contract address on Base network';
COMMENT ON COLUMN tokens.pair_address IS 'DEX pair address for price tracking';
COMMENT ON COLUMN tokens.trust_level IS 'Risk assessment: high, medium, or low';

-- Create portfolio_holdings table to track user investments
CREATE TABLE portfolio_holdings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    token_id UUID REFERENCES tokens(id) ON DELETE CASCADE,
    amount NUMERIC NOT NULL DEFAULT 0,
    average_purchase_price NUMERIC NOT NULL,
    total_invested NUMERIC NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, token_id)
);

COMMENT ON TABLE portfolio_holdings IS 'Tracks user token holdings and investment amounts';
COMMENT ON COLUMN portfolio_holdings.amount IS 'Total tokens owned by user';
COMMENT ON COLUMN portfolio_holdings.average_purchase_price IS 'Average price paid per token';

-- Create activities table to log all transactions
CREATE TABLE activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    token_id UUID REFERENCES tokens(id) ON DELETE CASCADE,
    activity_type TEXT NOT NULL CHECK (activity_type IN ('buy', 'sell')),
    amount NUMERIC NOT NULL,
    price_per_token NUMERIC NOT NULL,
    total_value NUMERIC NOT NULL,
    transaction_hash TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

COMMENT ON TABLE activities IS 'Logs all buy/sell transactions';
COMMENT ON COLUMN activities.activity_type IS 'Transaction type: buy or sell';
COMMENT ON COLUMN activities.transaction_hash IS 'Blockchain transaction hash';

-- Create indexes for better performance
CREATE INDEX idx_users_wallet_address ON users(wallet_address);
CREATE INDEX idx_tokens_contract_address ON tokens(contract_address);
CREATE INDEX idx_tokens_symbol ON tokens(symbol);
CREATE INDEX idx_portfolio_holdings_user_id ON portfolio_holdings(user_id);
CREATE INDEX idx_portfolio_holdings_token_id ON portfolio_holdings(token_id);
CREATE INDEX idx_activities_user_id ON activities(user_id);
CREATE INDEX idx_activities_token_id ON activities(token_id);
CREATE INDEX idx_activities_created_at ON activities(created_at DESC);

-- Create update triggers for updated_at columns
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_tokens_updated_at BEFORE UPDATE ON tokens
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_portfolio_holdings_updated_at BEFORE UPDATE ON portfolio_holdings
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
