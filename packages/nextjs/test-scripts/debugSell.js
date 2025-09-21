/**
 * Debug Sell Script
 *
 * This script helps debug the token selling issue by testing
 * balance fetching and sell calculations.
 */

async function debugSellIssue() {
  console.log('🔍 Debugging sell issue...\n');

  try {
    // Import required functions
    const { readContract, getBalance } = await import('wagmi/actions');
    const { parseEther, parseUnits, formatUnits } = await import('viem');

    // Test addresses
    const aeroAddress = '0x940181a94a35a4569e4529a3cdfb74e38fd98631'; // AERO token
    const userAddress = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'; // Default Hardhat account

    console.log('Testing AERO token balance...');

    // Test balance fetching
    const balance = await readContract({
      address: aeroAddress,
      abi: [
        {
          name: 'balanceOf',
          type: 'function',
          stateMutability: 'view',
          inputs: [{ name: 'account', type: 'address' }],
          outputs: [{ name: '', type: 'uint256' }]
        }
      ],
      functionName: 'balanceOf',
      args: [userAddress]
    });

    console.log('📊 AERO Balance (raw):', balance.toString());

    const formattedBalance = parseFloat(formatUnits(balance, 18));
    console.log('📊 AERO Balance (formatted):', formattedBalance.toFixed(6));

    // Test sell calculation
    const percentage = 50; // 50%
    const sellAmount = (formattedBalance * percentage) / 100;
    console.log('💰 Sell amount (50%):', sellAmount);

    if (sellAmount > 0) {
      const sellAmountWei = parseUnits(sellAmount.toFixed(18), 18);
      console.log('💰 Sell amount (wei):', sellAmountWei.toString());

      console.log('✅ Sell calculation looks good!');
      console.log('💡 If balance is 0, you need to buy some AERO tokens first');
    } else {
      console.log('❌ Sell amount is 0 - you may not have any AERO tokens');
    }

    // Test ETH balance
    console.log('\nTesting ETH balance...');
    const ethBalance = await getBalance({
      address: userAddress,
    });
    console.log('💰 ETH Balance:', formatUnits(ethBalance.value, 18));

  } catch (error) {
    console.error('❌ Debug test failed:', error);
  }
}

// Export for browser use
if (typeof window !== 'undefined') {
  window.debugSellIssue = debugSellIssue;
  console.log('💡 Run debugSellIssue() in browser console to debug sell issues');
}

// Run if called directly
if (typeof require !== 'undefined' && require.main === module) {
  debugSellIssue();
}

module.exports = { debugSellIssue };

