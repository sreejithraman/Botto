// Expo's automatic native mocks don't provide removable event subscriptions.
export const DEFAULT_ACTION_IDENTIFIER = "expo.modules.notifications.actions.DEFAULT";
export const requestPermissionsAsync = jest.fn();
export const getDevicePushTokenAsync = jest.fn();
export const setNotificationHandler = jest.fn();
export const addNotificationResponseReceivedListener = jest.fn(() => ({ remove: jest.fn() }));
export const addPushTokenListener = jest.fn(() => ({ remove: jest.fn() }));
export const getLastNotificationResponse = jest.fn(() => null);
export const clearLastNotificationResponse = jest.fn();
