import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { initDatabase } from '../src/services/db';
import { COLORS } from '../src/theme/colors';
import { MediaPipeWebViewHost } from '../src/components/MediaPipeWebViewHost';

export default function RootLayout() {
  useEffect(() => {
    initDatabase();
  }, []);

  return (
    <SafeAreaProvider style={{ backgroundColor: COLORS.background }}>
      <StatusBar style="dark" />
      <MediaPipeWebViewHost />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: COLORS.background },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="login" />
        <Stack.Screen name="home" />
        <Stack.Screen name="capture" />
        <Stack.Screen name="mode" />
        <Stack.Screen name="calibrate" />
        <Stack.Screen name="ar-canvas" />
        <Stack.Screen name="gallery" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="diagnostics" />
        <Stack.Screen name="debug" />
      </Stack>
    </SafeAreaProvider>
  );
}
