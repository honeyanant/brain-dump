import * as SplashScreen from 'expo-splash-screen';
import { useNavigationContainerRef, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { isRamBelowRecommended, getTotalMemoryBytes } from '@/services/hardware';
import { loadLlmState } from '@/services/storage/appPrefs';

void SplashScreen.preventAutoHideAsync();

/**
 * expo-router runs `router.replace` through `linkTo`, which calls `assertIsReady()`.
 * If we redirect in an effect before the root `NavigationContainer` mounts, navigation
 * throws and never runs — `index` renders `null` and the UI stays blank.
 * We wait for `navigationRef.isReady()` first, show a spinner instead of `null`, and fail
 * open to the main tabs on unexpected errors.
 */
export default function Index() {
  const router = useRouter();
  const navigationRef = useNavigationContainerRef();

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      // Wait until React Navigation is ready; otherwise router.replace is a no-op / throws.
      const deadline = Date.now() + 8000;
      while (!navigationRef.isReady()) {
        if (cancelled) return;
        if (Date.now() > deadline) {
          await SplashScreen.hideAsync();
          router.replace('/(tabs)');
          return;
        }
        await new Promise((r) => setTimeout(r, 16));
      }

      try {
        if (Platform.OS === 'web') {
          router.replace('/(tabs)');
          return;
        }

        const totalRam = await getTotalMemoryBytes();
        if (cancelled) return;

        if (isRamBelowRecommended(totalRam)) {
          router.replace('/incompatible');
          return;
        }

        const state = await loadLlmState();
        if (cancelled) return;

        if (state.onboardingComplete) {
          router.replace('/(tabs)');
          return;
        }

        router.replace('/onboarding');
      } catch (e) {
        console.error('[brain-dump] bootstrap error:', e);
        // Fail open — better a visible home screen than an endless blank route.
        router.replace('/(tabs)');
      } finally {
        await SplashScreen.hideAsync();
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [navigationRef, router]);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator accessibilityLabel="Loading" size="large" />
    </View>
  );
}
