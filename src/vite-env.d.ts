/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module 'react-katex' {
  import type { ComponentType, ReactNode } from 'react';
  export interface MathComponentProps {
    math?: string;
    children?: string;
    errorColor?: string;
    renderError?: (error: Error) => ReactNode;
  }
  export const InlineMath: ComponentType<MathComponentProps>;
  export const BlockMath: ComponentType<MathComponentProps>;
}
