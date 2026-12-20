import type { DetailedHTMLProps, HTMLAttributes, VideoHTMLAttributes } from 'react';

type AFrameElementProps = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
  [key: string]: unknown;
};

type AFrameVideoProps = DetailedHTMLProps<VideoHTMLAttributes<HTMLVideoElement>, HTMLVideoElement> & {
  playsinline?: string | boolean;
  'webkit-playsinline'?: string | boolean;
};

declare global {
  namespace JSX {
    interface IntrinsicElements {
      'a-scene': AFrameElementProps;
      'a-assets': AFrameElementProps;
      'a-entity': AFrameElementProps;
      'a-camera': AFrameElementProps;
      'a-gltf-model': AFrameElementProps;
      'a-image': AFrameElementProps;
      'a-video': AFrameElementProps;
      'a-box': AFrameElementProps;
      'a-sphere': AFrameElementProps;
      'a-cylinder': AFrameElementProps;
      'a-torus': AFrameElementProps;
      'a-ring': AFrameElementProps;
      'a-cone': AFrameElementProps;
      'a-plane': AFrameElementProps;
      'a-text': AFrameElementProps;
      'a-light': AFrameElementProps;
      video: AFrameVideoProps;
    }
  }
}

export {};
