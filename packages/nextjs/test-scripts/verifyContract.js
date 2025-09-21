/**
 * Contract Verification Script
 *
 * This script helps verify that the CoinSwipe contract is properly deployed
 * and accessible from the frontend application.
 */

async function verifyContract() {
  console.log('🔍 Verifying CoinSwipe Contract...\n');

  try {
    // Check if we're running in the browser environment
    if (typeof window === 'undefined') {
      console.log('❌ This script must be run in the browser console');
      console.log('💡 Open your Next.js app and paste this script in the browser console');
      return;
    }

    // Check if wagmi is available
    if (!window.wagmi) {
      console.log('❌ wagmi is not available in the browser');
      return;
    }

    console.log('✅ wagmi is available');

    // Check if the contract is deployed
    const deployedContracts = await import('../contracts/deployedContracts.ts');
    const hardhatContracts = deployedContracts.default[31337]; // Hardhat chain ID

    if (!hardhatContracts || !hardhatContracts.CoinSwipe) {
      console.log('❌ CoinSwipe contract not found in deployed contracts');
      console.log('💡 Make sure you have deployed the contract with: npx hardhat deploy --network localhost');
      return;
    }

    const contractAddress = hardhatContracts.CoinSwipe.address;
    console.log('✅ Contract found at:', contractAddress);

    // Check if we're connected to the right network
    const { getAccount } = await import('wagmi');
    const account = getAccount();

    if (!account.address) {
      console.log('❌ Wallet not connected');
      console.log('💡 Please connect your wallet first');
      return;
    }

    console.log('✅ Wallet connected:', account.address);

    // Check chain ID
    if (account.chainId !== 31337) {
      console.log('⚠️  Not connected to Hardhat network');
      console.log('💡 Current chain ID:', account.chainId);
      console.log('💡 Expected chain ID: 31337 (Hardhat)');
      console.log('💡 Please switch to the Hardhat network in your wallet');
      return;
    }

    console.log('✅ Connected to Hardhat network (chain ID: 31337)');

    // Try to read contract data
    const { readContract } = await import('wagmi/actions');

    try {
      const feePercentage = await readContract({
        address: contractAddress,
        abi: hardhatContracts.CoinSwipe.abi,
        functionName: 'feePercentage',
      });

      console.log('✅ Fee percentage:', feePercentage.toString(), 'basis points');

      const feeCollectionAddress = await readContract({
        address: contractAddress,
        abi: hardhatContracts.CoinSwipe.abi,
        functionName: 'feeCollectionAddress',
      });

      console.log('✅ Fee collection address:', feeCollectionAddress);

      const owner = await readContract({
        address: contractAddress,
        abi: hardhatContracts.CoinSwipe.abi,
        functionName: 'owner',
      });

      console.log('✅ Contract owner:', owner);

      const router = await readContract({
        address: contractAddress,
        abi: hardhatContracts.CoinSwipe.abi,
        functionName: 'uniswapRouter',
      });

      console.log('✅ Uniswap router:', router);

    } catch (error) {
      console.log('❌ Failed to read contract data:', error.message);
      return;
    }

    console.log('\n🎉 CoinSwipe Contract Verification Complete!');
    console.log('📋 Summary:');
    console.log('   ✅ Contract deployed and accessible');
    console.log('   ✅ Connected to Hardhat network');
    console.log('   ✅ Contract functions working');
    console.log('   ✅ Ready for token swaps');

    console.log('\n🚀 You can now test token buying/selling in the app!');

  } catch (error) {
    console.error('❌ Verification failed:', error.message);
  }
}

// Export for browser use
if (typeof window !== 'undefined') {
  window.verifyContract = verifyContract;
  console.log('💡 Run verifyContract() in the browser console to verify the contract');
}

// Run if called directly
if (typeof require !== 'undefined' && require.main === module) {
  verifyContract();
}

module.exports = { verifyContract };
