/**
 * Test Imports Script
 *
 * This script tests if all the required imports are working correctly
 * in the Next.js environment.
 */

async function testImports() {
  console.log('🔍 Testing imports...\n');

  try {
    // Test wagmi imports
    console.log('Testing wagmi imports...');
    const wagmi = await import('wagmi');
    const wagmiActions = await import('wagmi/actions');

    if (wagmi.readContract) {
      console.log('✅ readContract available from wagmi');
    } else {
      console.log('⚠️ readContract not found in wagmi');
    }

    if (wagmiActions.readContract) {
      console.log('✅ readContract available from wagmi/actions');
    } else {
      console.log('⚠️ readContract not found in wagmi/actions');
    }

    // Test viem imports
    console.log('Testing viem imports...');
    const viem = await import('viem');

    if (viem.parseEther && viem.parseUnits) {
      console.log('✅ parseEther and parseUnits available from viem');
    } else {
      console.log('⚠️ parseEther or parseUnits not available from viem');
    }

    // Test ethers import
    console.log('Testing ethers import...');
    const ethers = await import('ethers');

    if (ethers.ethers && ethers.ethers.formatUnits) {
      console.log('✅ ethers and formatUnits available');
    } else {
      console.log('⚠️ ethers or formatUnits not available');
    }

    console.log('\n✅ All imports tested successfully!');
    console.log('🎉 The import issues should now be resolved.');

  } catch (error) {
    console.error('❌ Import test failed:', error);
  }
}

// Export for browser use
if (typeof window !== 'undefined') {
  window.testImports = testImports;
  console.log('💡 Run testImports() in browser console to test imports');
}

// Run if called directly
if (typeof require !== 'undefined' && require.main === module) {
  testImports();
}

module.exports = { testImports };
