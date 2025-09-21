/**
 * Test Script: Verify Hardcoded Tokens
 * 
 * This script verifies that our hardcoded tokens in the real-time service
 * match the tokens that have been tested and verified on Base mainnet fork.
 */

console.log('🧪 Testing CoinSwipe Token Integration\n');

// Import our token data
const { realTimeService } = require('../components/services/realTimeService.ts');

// Verified token addresses from our tests
const VERIFIED_TOKENS = {
  WETH: '0x4200000000000000000000000000000000000006',
  USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', 
  DAI: '0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb'
};

// Test pricing data from our mainnet fork tests
const EXPECTED_PRICES = {
  WETH: 4362.60, // From test: 1 WETH = 4,362 USDC
  USDC: 1.0001,  // Stable around $1
  DAI: 1.0012    // Stable around $1
};

async function testTokens() {
  try {
    console.log('📊 Loading tokens from real-time service...');
    
    // Initialize the service (will load hardcoded tokens)
    await realTimeService.initializeConnection();
    const tokens = await realTimeService.fetchTrendingTokens();
    
    console.log(`✅ Loaded ${tokens.length} tokens\n`);
    
    // Verify each token
    tokens.forEach((token, index) => {
      const symbol = token.baseToken.symbol;
      const address = token.baseToken.address;
      const price = parseFloat(token.priceUsd);
      
      console.log(`${index + 1}. ${symbol} (${token.baseToken.name})`);
      console.log(`   Address: ${address}`);
      console.log(`   Price: $${price}`);
      console.log(`   Liquidity: $${token.liquidity?.usd?.toLocaleString() || 'N/A'}`);
      
      // Check if this is a verified token
      const isVerified = Object.values(VERIFIED_TOKENS).includes(address);
      if (isVerified) {
        console.log(`   ✅ VERIFIED - This token has been tested on Base mainnet fork`);
      } else {
        console.log(`   ⚠️  UNVERIFIED - Added for variety, may need testing`);
      }
      
      console.log('');
    });
    
    console.log('🎯 Summary:');
    console.log(`   Total tokens: ${tokens.length}`);
    
    const verifiedCount = tokens.filter(token => 
      Object.values(VERIFIED_TOKENS).includes(token.baseToken.address)
    ).length;
    
    console.log(`   Verified tokens: ${verifiedCount}`);
    console.log(`   Additional tokens: ${tokens.length - verifiedCount}`);
    
    console.log('\n✅ All tokens loaded successfully!');
    console.log('🔗 Ready for CoinSwipe testing on Hardhat network');
    
  } catch (error) {
    console.error('❌ Error testing tokens:', error);
  }
}

// Run if called directly
if (require.main === module) {
  testTokens();
}

module.exports = { testTokens, VERIFIED_TOKENS, EXPECTED_PRICES };
