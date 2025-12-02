import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Play, Pause, SkipForward, SkipBack, List, Sliders, Music, Info, Upload, AlertCircle, Mic2, FolderOpen } from 'lucide-react';
import { Track, PlayerView } from './types';
import Knob from './components/Knob';
import Visualizer from './components/Visualizer';
import { generateTrackTrivia, suggestEqualizerSettings, fetchLyrics } from './services/geminiService';

// Sample data with reliable CORS-enabled URLs from Google UAMP
const DEFAULT_TRACKS: Track[] = [
  {
    id: '1',
    title: 'Waking Up',
    artist: 'The Kyoto Connection',
    album: 'Wake Up',
    coverUrl: 'https://storage.googleapis.com/uamp/The_Kyoto_Connection_-_Wake_Up/art.jpg',
    url: 'https://storage.googleapis.com/uamp/The_Kyoto_Connection_-_Wake_Up/01_-_Intro_-_The_Way_Of_Waking_Up_Step_1.mp3'
  },
  {
    id: '2',
    title: 'Geisha',
    artist: 'The Kyoto Connection',
    album: 'Wake Up',
    coverUrl: 'https://storage.googleapis.com/uamp/The_Kyoto_Connection_-_Wake_Up/art.jpg',
    url: 'https://storage.googleapis.com/uamp/The_Kyoto_Connection_-_Wake_Up/02_-_Geisha.mp3'
  },
  {
    id: '3',
    title: 'Voyage I - Waterfall',
    artist: 'The Kyoto Connection',
    album: 'Wake Up',
    coverUrl: 'https://storage.googleapis.com/uamp/The_Kyoto_Connection_-_Wake_Up/art.jpg',
    url: 'https://storage.googleapis.com/uamp/The_Kyoto_Connection_-_Wake_Up/03_-_Voyage_I_-_Waterfall.mp3'
  },
  {
    id: '4',
    title: 'The Music In You',
    artist: 'The Kyoto Connection',
    album: 'Wake Up',
    coverUrl: 'https://storage.googleapis.com/uamp/The_Kyoto_Connection_-_Wake_Up/art.jpg',
    url: 'https://storage.googleapis.com/uamp/The_Kyoto_Connection_-_Wake_Up/05_-_The_Music_In_You.mp3'
  },
  {
    id: '5',
    title: 'Aliens',
    artist: 'The Kyoto Connection',
    album: 'Wake Up',
    coverUrl: 'https://storage.googleapis.com/uamp/The_Kyoto_Connection_-_Wake_Up/art.jpg',
    url: 'https://storage.googleapis.com/uamp/The_Kyoto_Connection_-_Wake_Up/04_-_Aliens.mp3'
  }
];

export default function App() {
  // --- State ---
  const [tracks, setTracks] = useState<Track[]>(DEFAULT_TRACKS);
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [view, setView] = useState<PlayerView>(PlayerView.MAIN);
  const [trivia, setTrivia] = useState<string>('');
  const [lyrics, setLyrics] = useState<string>('');
  const [isLyricsLoading, setIsLyricsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  
  // Audio Context & Nodes
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const bassNodeRef = useRef<BiquadFilterNode | null>(null);
  const trebleNodeRef = useRef<BiquadFilterNode | null>(null);

  // API Debounce Refs
  const triviaTimeoutRef = useRef<number | null>(null);
  const lyricsTimeoutRef = useRef<number | null>(null);
  const lastProcessedTrackIdRef = useRef<string | null>(null);

  // EQ State
  const [bass, setBass] = useState(0);
  const [treble, setTreble] = useState(0);
  const [preamp, setPreamp] = useState(0);

  // --- Initialization ---

  const initAudioContext = () => {
    if (audioContextRef.current) return;

    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioContextClass();
    audioContextRef.current = ctx;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048; // Increased resolution for visualizer
    analyserRef.current = analyser;

    const gainNode = ctx.createGain();
    gainNodeRef.current = gainNode;

    // Filters (EQ)
    const bassNode = ctx.createBiquadFilter();
    bassNode.type = 'lowshelf';
    bassNode.frequency.value = 200;
    bassNodeRef.current = bassNode;

    const trebleNode = ctx.createBiquadFilter();
    trebleNode.type = 'highshelf';
    trebleNode.frequency.value = 3000;
    trebleNodeRef.current = trebleNode;

    // Connect nodes
    // Source -> Bass -> Treble -> Analyser -> Gain -> Destination
    if (audioRef.current) {
        // Check if source already exists to prevent error on re-init
        if (!sourceNodeRef.current) {
            try {
                const source = ctx.createMediaElementSource(audioRef.current);
                sourceNodeRef.current = source;
                source.connect(bassNode);
                bassNode.connect(trebleNode);
                trebleNode.connect(analyser);
                analyser.connect(gainNode);
                gainNode.connect(ctx.destination);
            } catch (e) {
                console.error("Error creating MediaElementSource:", e);
            }
        }
    }
  };

  // --- Handlers ---

  const handlePlayPause = async () => {
    if (!audioContextRef.current) {
      initAudioContext();
    }
    if (audioContextRef.current?.state === 'suspended') {
      await audioContextRef.current.resume();
    }

    if (isPlaying) {
      audioRef.current?.pause();
      setIsPlaying(false);
    } else {
      audioRef.current?.play().then(() => {
          setIsPlaying(true);
      }).catch(e => {
        console.error("Play failed:", e);
        // Play failed usually due to user interaction policy or error
      });
    }
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
      setDuration(audioRef.current.duration || 0);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    if (audioRef.current) {
      audioRef.current.currentTime = time;
      setCurrentTime(time);
    }
  };

  const handleTrackChange = useCallback((index: number) => {
    if (index < 0 || index >= tracks.length) return;
    
    const nextTrack = tracks[index];

    // 1. Update React UI State
    setCurrentTrackIndex(index);
    setErrorMessage(null);
    setTrivia('');
    setLyrics('');

    // 2. Immediate Audio Logic (Bypass React Render Cycle for playback)
    // We update the src manually to avoid the setTimeout() which triggers autoplay blocks
    if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = nextTrack.url;
        audioRef.current.load(); // Ensure browser acknowledges new source
        
        if (!audioContextRef.current) {
            initAudioContext();
        }
        if (audioContextRef.current?.state === 'suspended') {
            audioContextRef.current.resume();
        }

        const playPromise = audioRef.current.play();
        if (playPromise !== undefined) {
            playPromise.then(() => {
                setIsPlaying(true);
            }).catch(e => {
                console.log("Auto-play prevented (likely interaction needed):", e);
                setIsPlaying(false);
            });
        }
    }
  }, [tracks]);

  // --- API Side Effects with Debounce ---
  useEffect(() => {
    const track = tracks[currentTrackIndex];
    if (!track) return;

    // Clear previous timeouts to prevent race conditions or spam
    if (triviaTimeoutRef.current) clearTimeout(triviaTimeoutRef.current);
    if (lyricsTimeoutRef.current) clearTimeout(lyricsTimeoutRef.current);

    // Debounce Trivia Call
    triviaTimeoutRef.current = setTimeout(() => {
        generateTrackTrivia(track.artist, track.title).then(setTrivia);
    }, 1000) as unknown as number; // Wait 1s before fetching trivia to ensure user stays on track

    // Debounce Lyrics Call (Only if view is LYRICS)
    if (view === PlayerView.LYRICS) {
        setIsLyricsLoading(true); // Show loading immediately
        lyricsTimeoutRef.current = setTimeout(() => {
            fetchLyrics(track.artist, track.title).then(text => {
                setLyrics(text);
                setIsLyricsLoading(false);
            });
        }, 1000) as unknown as number;
    }

    return () => {
        if (triviaTimeoutRef.current) clearTimeout(triviaTimeoutRef.current);
        if (lyricsTimeoutRef.current) clearTimeout(lyricsTimeoutRef.current);
    };
  }, [currentTrackIndex, view, tracks]); // Only re-run if track changes or view changes to/from Lyrics

  const handleNext = () => {
    handleTrackChange((currentTrackIndex + 1) % tracks.length);
  };

  const handlePrev = () => {
    handleTrackChange((currentTrackIndex - 1 + tracks.length) % tracks.length);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files[0]) {
      const file = files[0];
      const url = URL.createObjectURL(file);
      const newTrack: Track = {
        id: Date.now().toString(),
        title: file.name.replace(/\.[^/.]+$/, ""),
        artist: 'Utilisateur',
        album: 'Fichiers locaux',
        coverUrl: 'https://picsum.photos/400/400?grayscale',
        url: url,
        file: file
      };
      // Insert at beginning and play
      const newTracks = [newTrack, ...tracks];
      setTracks(newTracks);
      // Wait for state update is not reliable for immediate play, so we call handler logic manually
      // But here we can use the index 0 since we prepend
      setTimeout(() => handleTrackChange(0), 50); 
    }
  };

  const handleDirectoryUpload = async () => {
    // Check browser support
    if (!('showDirectoryPicker' in window)) {
        alert("Votre navigateur ne supporte pas l'accès direct aux dossiers. Veuillez essayer sur Chrome ou Edge sur PC/Android.");
        return;
    }

    try {
        const dirHandle = await (window as any).showDirectoryPicker();
        const newTracks: Track[] = [];

        // Recursive function to scan directory
        const processEntry = async (handle: any, path: string) => {
            if (handle.kind === 'file') {
                const file = await handle.getFile();
                if (file.type.startsWith('audio/') || file.name.endsWith('.mp3') || file.name.endsWith('.wav') || file.name.endsWith('.flac')) {
                    newTracks.push({
                        id: `local-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
                        title: file.name.replace(/\.[^/.]+$/, ""),
                        artist: 'Artiste Local',
                        album: path, // Use folder name as album
                        coverUrl: 'https://picsum.photos/400/400?grayscale&blur=2',
                        url: URL.createObjectURL(file),
                        file: file
                    });
                }
            } else if (handle.kind === 'directory') {
                for await (const entry of handle.values()) {
                    await processEntry(entry, handle.name);
                }
            }
        };

        await processEntry(dirHandle, dirHandle.name);

        if (newTracks.length > 0) {
            setTracks(prev => [...newTracks, ...prev]);
            setTrivia(`${newTracks.length} titres ajoutés depuis le dossier.`);
        } else {
            setTrivia("Aucun fichier audio trouvé dans ce dossier.");
        }

    } catch (err) {
        console.error("Accès dossier annulé ou erreur:", err);
    }
  };

  const handleAudioError = (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
      const target = e.currentTarget;
      const err = target.error;
      console.error("Audio playback error object:", err);
      
      let msg = "Erreur inconnue";
      if (err) {
          switch (err.code) {
              case err.MEDIA_ERR_ABORTED: msg = "Chargement annulé"; break;
              case err.MEDIA_ERR_NETWORK: msg = "Erreur réseau"; break;
              case err.MEDIA_ERR_DECODE: msg = "Fichier corrompu ou format incompatible"; break;
              case err.MEDIA_ERR_SRC_NOT_SUPPORTED: msg = "Source non supportée ou introuvable (404)"; break;
              default: msg = "Erreur de lecture";
          }
      }
      setErrorMessage(`${msg}. Passage au titre suivant...`);
      setIsPlaying(false);

      // Auto-skip logic
      setTimeout(() => {
          handleNext();
      }, 2000);
  };

  // --- EQ Handlers ---
  
  useEffect(() => {
    if (bassNodeRef.current) bassNodeRef.current.gain.value = bass;
    if (trebleNodeRef.current) trebleNodeRef.current.gain.value = treble;
    if (gainNodeRef.current) gainNodeRef.current.gain.value = volume + (preamp / 10);
  }, [bass, treble, volume, preamp]);

  const applySmartEQ = async () => {
    const settings = await suggestEqualizerSettings(tracks[currentTrackIndex].title); 
    setBass(settings.bass);
    setTreble(settings.treble);
  };


  // --- Format Helpers ---

  const formatTime = (time: number) => {
    if (isNaN(time)) return "0:00";
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
  };

  const currentTrack = tracks[currentTrackIndex];

  return (
    <div className="h-screen w-screen bg-[#0f172a] text-white overflow-hidden flex flex-col font-sans">
      
      {/* --- Top Bar --- */}
      <div className="flex justify-between items-center p-4 bg-[#1e293b]/50 backdrop-blur-md z-10 border-b border-white/5">
        <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center font-tech shadow-[0_0_15px_rgba(37,99,235,0.6)]">
                P
            </div>
            <span className="font-tech font-bold text-lg tracking-widest text-blue-100">POWER<span className="text-blue-500">AUDIO</span></span>
        </div>
        <div className="flex gap-4">
             <button 
                onClick={() => setView(view === PlayerView.LYRICS ? PlayerView.MAIN : PlayerView.LYRICS)}
                className={`p-2 rounded-full transition-all ${view === PlayerView.LYRICS ? 'bg-purple-600 shadow-[0_0_10px_#9333ea]' : 'hover:bg-white/10'}`}
                title="Paroles"
            >
                <Mic2 size={20} />
            </button>
            <button 
                onClick={() => setView(view === PlayerView.LIBRARY ? PlayerView.MAIN : PlayerView.LIBRARY)}
                className={`p-2 rounded-full transition-all ${view === PlayerView.LIBRARY ? 'bg-blue-600 shadow-[0_0_10px_#2563eb]' : 'hover:bg-white/10'}`}
                title="Bibliothèque"
            >
                <List size={20} />
            </button>
            <button 
                onClick={() => setView(view === PlayerView.EQ ? PlayerView.MAIN : PlayerView.EQ)}
                className={`p-2 rounded-full transition-all ${view === PlayerView.EQ ? 'bg-orange-600 shadow-[0_0_10px_#ea580c]' : 'hover:bg-white/10'}`}
                title="Égaliseur"
            >
                <Sliders size={20} />
            </button>
        </div>
      </div>

      {/* --- Main Content Area --- */}
      <div className="flex-1 relative flex flex-col justify-center items-center overflow-hidden">
        
        {/* Background Blur Art */}
        <div className="absolute inset-0 z-0 opacity-20 pointer-events-none transition-all duration-1000 ease-in-out"
             style={{
                 backgroundImage: `url(${currentTrack.coverUrl})`,
                 backgroundSize: 'cover',
                 backgroundPosition: 'center',
                 filter: 'blur(50px)'
             }}
        />

        {/* Visualizer Layer */}
        <div className="absolute inset-0 z-0 flex items-center justify-center">
             <Visualizer analyser={analyserRef.current} isPlaying={isPlaying} />
        </div>

        {/* View Switcher */}
        {view === PlayerView.MAIN && (
            <div className="z-10 flex flex-col items-center justify-center w-full max-w-md px-6 animate-fade-in">
                {/* Error Banner */}
                {errorMessage && (
                    <div className="mb-4 flex items-center gap-2 bg-red-500/20 border border-red-500/50 p-3 rounded-lg text-red-200 text-sm animate-pulse">
                        <AlertCircle size={16} />
                        <span>{errorMessage}</span>
                    </div>
                )}

                {/* Album Art Container */}
                <div className="relative w-64 h-64 md:w-80 md:h-80 mb-8 group">
                     {/* Glossy Art */}
                    <img 
                        src={currentTrack.coverUrl} 
                        alt="Album Art" 
                        className={`w-full h-full object-cover rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.5)] border border-white/10 transition-transform duration-700 ${isPlaying ? 'scale-100' : 'scale-95 grayscale-[0.5]'}`}
                    />
                    {/* Trivia Overlay */}
                    {trivia && !errorMessage && (
                        <div className="absolute -bottom-6 left-0 right-0 bg-black/70 backdrop-blur-md p-2 rounded-xl border border-white/10 translate-y-full opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none">
                             <div className="flex items-start gap-2">
                                <Info size={16} className="text-blue-400 mt-1 flex-shrink-0" />
                                <p className="text-xs text-gray-200">{trivia}</p>
                             </div>
                        </div>
                    )}
                </div>

                {/* Track Info */}
                <div className="text-center space-y-2 mb-6 w-full">
                    <h1 className="text-2xl md:text-3xl font-bold font-tech text-transparent bg-clip-text bg-gradient-to-r from-white to-gray-400 truncate">
                        {currentTrack.title}
                    </h1>
                    <p className="text-blue-400 font-medium tracking-wide truncate">{currentTrack.artist}</p>
                    <p className="text-gray-500 text-sm truncate">{currentTrack.album}</p>
                </div>
            </div>
        )}

        {view === PlayerView.LYRICS && (
             <div className="z-10 w-full max-w-md h-[60vh] px-4 animate-fade-in bg-black/60 backdrop-blur-xl rounded-2xl border border-white/5 flex flex-col relative overflow-hidden">
                <div className="flex justify-between items-center p-4 border-b border-white/5 shrink-0">
                    <h2 className="text-lg font-tech text-purple-400">PAROLES</h2>
                    <span className="text-xs text-purple-300/60 font-mono">POWERED BY GEMINI</span>
                </div>
                <div className="overflow-y-auto flex-1 p-6 text-center space-y-4 scroll-smooth">
                    {isLyricsLoading ? (
                        <div className="flex flex-col items-center justify-center h-full space-y-4">
                            <div className="w-8 h-8 border-4 border-purple-500 border-t-transparent rounded-full animate-spin"></div>
                            <p className="text-sm text-purple-300 animate-pulse">Recherche des paroles...</p>
                        </div>
                    ) : (
                        <div className="text-lg md:text-xl leading-relaxed font-medium text-purple-100 whitespace-pre-wrap">
                            {lyrics || "Paroles non trouvées."}
                        </div>
                    )}
                </div>
                 {/* Fade out bottom */}
                 <div className="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-black/80 to-transparent pointer-events-none"></div>
             </div>
        )}

        {view === PlayerView.EQ && (
            <div className="z-10 w-full max-w-md px-6 animate-fade-in bg-black/40 backdrop-blur-xl p-8 rounded-3xl border border-white/5 shadow-2xl">
                <div className="flex justify-between items-center mb-6">
                    <h2 className="text-xl font-tech text-orange-500">EQUALIZER</h2>
                    <button onClick={applySmartEQ} className="text-xs bg-orange-500/20 text-orange-400 px-3 py-1 rounded-full hover:bg-orange-500/40 transition">
                        AUTO AI
                    </button>
                </div>
                
                <div className="grid grid-cols-2 gap-8 justify-items-center">
                    <Knob 
                        value={bass} 
                        min={-12} 
                        max={12} 
                        onChange={setBass} 
                        label="BASS" 
                        color="orange"
                    />
                    <Knob 
                        value={treble} 
                        min={-12} 
                        max={12} 
                        onChange={setTreble} 
                        label="TREBLE" 
                        color="orange"
                    />
                     <Knob 
                        value={preamp} 
                        min={-5} 
                        max={5} 
                        onChange={setPreamp} 
                        label="PREAMP" 
                        color="orange"
                    />
                     <Knob 
                        value={volume * 100} 
                        min={0} 
                        max={100} 
                        onChange={(v) => setVolume(v / 100)} 
                        label="VOLUME" 
                        color="orange"
                    />
                </div>
            </div>
        )}

        {view === PlayerView.LIBRARY && (
             <div className="z-10 w-full max-w-md h-[60vh] px-4 animate-fade-in bg-slate-900/80 backdrop-blur-xl rounded-2xl border border-white/5 flex flex-col">
                <div className="flex justify-between items-center p-4 border-b border-white/5">
                    <h2 className="text-lg font-tech text-blue-400">BIBLIOTHÈQUE</h2>
                    <div className="flex gap-2">
                        <button 
                            onClick={handleDirectoryUpload} 
                            className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-full transition"
                            title="Ouvrir un dossier"
                        >
                            <FolderOpen size={20} />
                        </button>
                        <label className="cursor-pointer p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-full transition" title="Ouvrir un fichier">
                            <Upload size={20} />
                            <input type="file" accept="audio/*" onChange={handleFileUpload} className="hidden" />
                        </label>
                    </div>
                </div>
                <div className="overflow-y-auto flex-1 p-2 space-y-1">
                    {tracks.map((track, idx) => (
                        <div 
                            key={track.id}
                            onClick={() => handleTrackChange(idx)}
                            className={`flex items-center gap-3 p-3 rounded-xl cursor-pointer transition-colors ${idx === currentTrackIndex ? 'bg-blue-600/20 border border-blue-500/30' : 'hover:bg-white/5'}`}
                        >
                            <img src={track.coverUrl} className="w-10 h-10 rounded-md object-cover" alt="cover" />
                            <div className="flex-1 min-w-0">
                                <p className={`font-medium truncate ${idx === currentTrackIndex ? 'text-blue-400' : 'text-gray-200'}`}>{track.title}</p>
                                <p className="text-xs text-gray-500 truncate">{track.artist}</p>
                            </div>
                            {idx === currentTrackIndex && <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />}
                        </div>
                    ))}
                </div>
             </div>
        )}

      </div>

      {/* --- Bottom Controls --- */}
      <div className="bg-[#0b1120] border-t border-white/5 p-6 pb-8 z-20 shadow-[0_-10px_40px_rgba(0,0,0,0.5)]">
        <div className="max-w-xl mx-auto space-y-6">
            
            {/* Scrubber */}
            <div className="group">
                 <input 
                    type="range" 
                    min={0} 
                    max={duration || 100} 
                    value={currentTime} 
                    onChange={handleSeek}
                    className="w-full h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:shadow-[0_0_10px_white] transition-all hover:h-2"
                />
                <div className="flex justify-between text-xs text-gray-500 mt-2 font-mono">
                    <span>{formatTime(currentTime)}</span>
                    <span>{formatTime(duration)}</span>
                </div>
            </div>

            {/* Main Buttons */}
            <div className="flex justify-between items-center px-4">
                 <button className="text-gray-400 hover:text-white transition" onClick={() => {/* Shuffle logic */}}>
                     <Music size={20} />
                 </button>
                 
                 <div className="flex items-center gap-6">
                     <button onClick={handlePrev} className="text-gray-300 hover:text-blue-400 transition active:scale-90">
                         <SkipBack size={32} fill="currentColor" />
                     </button>
                     
                     <button 
                        onClick={handlePlayPause}
                        className="w-16 h-16 rounded-full bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center shadow-[0_0_20px_rgba(37,99,235,0.4)] hover:shadow-[0_0_30px_rgba(37,99,235,0.6)] active:scale-95 transition-all border border-white/10"
                    >
                        {isPlaying ? <Pause size={32} fill="white" /> : <Play size={32} fill="white" className="ml-1"/>}
                     </button>

                     <button onClick={handleNext} className="text-gray-300 hover:text-blue-400 transition active:scale-90">
                         <SkipForward size={32} fill="currentColor" />
                     </button>
                 </div>

                 <div className="w-8">
                     {/* Placeholder for loop or other icon to balance layout */}
                 </div>
            </div>
        </div>
      </div>

      {/* Hidden Audio Element */}
      <audio 
        ref={audioRef}
        // Note: we set src manually in handleTrackChange, but we keep this sync'd for clarity
        src={currentTrack.url}
        onTimeUpdate={handleTimeUpdate}
        onEnded={handleNext}
        onError={handleAudioError}
        crossOrigin="anonymous"
        preload="auto"
      />
    </div>
  );
}