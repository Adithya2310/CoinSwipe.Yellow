/**
 * Yellow SDK Components Index
 * 
 * Central export file for all Yellow SDK integration components
 */

// Core SDK Provider
export { 
  YellowSDKProvider, 
  useYellowSDK, 
  useYellowSwap, 
  useYellowBalance 
} from './YellowSDKProvider';

// Transaction Management
export { 
  useYellowTransactionManager,
  YellowTransactionStatus,
  YellowTransactionHistory
} from './YellowTransactionManager';
export type { 
  YellowSwapParams,
  YellowTransactionResult,
  YellowTransactionManagerHook
} from './YellowTransactionManager';

// WebSocket Communication
export { 
  YellowWebSocketProvider,
  useYellowWebSocket,
  useYellowPrices,
  useYellowTransactionUpdates,
  YellowConnectionStatus
} from './YellowWebSocket';

// State Channel Management
export { 
  useStateChannelManager,
  StateChannelCard
} from './YellowStateChannel';
export type { 
  StateChannelInfo,
  ChannelTransaction,
  SettlementStrategy,
  ChannelStatus
} from './YellowStateChannel';

// Settlement Management
export { 
  useSettlementManager,
  SettlementConfig,
  SettlementHistory
} from './YellowSettlement';
export type { 
  SettlementTransaction,
  GasEstimate,
  BatchSettlementConfig
} from './YellowSettlement';

// CoinSwipe Integration
export {
  useYellowCoinSwipeIntegration,
  YellowCoinSwipeStatus,
  YellowPerformanceComparison
} from './YellowCoinSwipeIntegration';
export type {
  YellowSwapInterface,
  YellowSellInterface
} from './YellowCoinSwipeIntegration';
