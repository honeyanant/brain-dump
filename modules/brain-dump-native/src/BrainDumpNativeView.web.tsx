import * as React from 'react';

import { BrainDumpNativeViewProps } from './BrainDumpNative.types';

export default function BrainDumpNativeView(props: BrainDumpNativeViewProps) {
  return (
    <div>
      <iframe
        style={{ flex: 1 }}
        src={props.url}
        onLoad={() => props.onLoad({ nativeEvent: { url: props.url } })}
      />
    </div>
  );
}
