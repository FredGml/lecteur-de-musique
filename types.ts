export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  url: string;
  file?: File; // For user uploaded files
}

export interface EqualizerBand {
  id: number;
  label: string;
  frequency: number;
  gain: number; // -12 to 12
}

export enum PlayerView {
  MAIN = 'MAIN',
  LIBRARY = 'LIBRARY',
  EQ = 'EQ',
  LYRICS = 'LYRICS'
}

export interface AudioVisualizerData {
  dataArray: Uint8Array;
}