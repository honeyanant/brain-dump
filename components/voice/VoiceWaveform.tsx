import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

type Props = {
  active: boolean;
  amplitude: number;
};

function VoiceWaveformComponent({ active, amplitude }: Props) {
  const smoothedAmplitude = Math.max(0.06, Math.min(1, amplitude * 0.75));

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {Array.from({ length: 18 }).map((_, idx) => {
          const factor = 0.35 + (Math.sin(idx * 0.7) + 1) * 0.18;
          const h = 14 + smoothedAmplitude * 64 * factor;
          return <View key={idx} style={[styles.bar, { height: h, opacity: active ? 0.9 : 0.25 }]} />;
        })}
      </View>
    </View>
  );
}

export const VoiceWaveform = memo(VoiceWaveformComponent);

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    width: '100%',
    height: 100,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'visible',
    paddingVertical: 16,
    paddingBottom: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  bar: {
    width: 6,
    borderRadius: 999,
    backgroundColor: '#A7D7C5',
  },
});
