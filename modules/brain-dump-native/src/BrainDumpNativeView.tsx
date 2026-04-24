import { requireNativeView } from 'expo';
import * as React from 'react';

import { BrainDumpNativeViewProps } from './BrainDumpNative.types';

const NativeView: React.ComponentType<BrainDumpNativeViewProps> =
  requireNativeView('BrainDumpNative');

export default function BrainDumpNativeView(props: BrainDumpNativeViewProps) {
  return <NativeView {...props} />;
}
