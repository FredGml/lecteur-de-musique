import React, { useEffect, useRef } from 'react';

interface VisualizerProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
}

const Visualizer: React.FC<VisualizerProps> = ({ analyser, isPlaying }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number>();
  const rotationRef = useRef(0);

  const draw = () => {
    if (!canvasRef.current || !analyser) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    analyser.getByteFrequencyData(dataArray);

    const width = canvas.width;
    const height = canvas.height;
    const centerX = width / 2;
    const centerY = height / 2;
    
    // Config
    const maxBarHeight = Math.min(width, height) * 0.25;
    const baseRadius = Math.min(width, height) * 0.25;

    ctx.clearRect(0, 0, width, height);

    // Calculate Bass Energy for "Thump" effect
    // Frequencies 0-10 roughly (depending on sample rate)
    let bassEnergy = 0;
    const bassBinCount = Math.floor(bufferLength * 0.05); // Low end
    for (let i = 0; i < bassBinCount; i++) {
        bassEnergy += dataArray[i];
    }
    const bassAvg = bassEnergy / bassBinCount;
    const bassScale = isPlaying ? 1 + (bassAvg / 255) * 0.15 : 1; // Pulse up to 15%

    // Update rotation
    if (isPlaying) {
        rotationRef.current += 0.005; // Constant slow rotation
    }

    const currentRadius = baseRadius * bassScale;

    // Draw Glow Background
    if (isPlaying && bassAvg > 100) {
        ctx.beginPath();
        const gradient = ctx.createRadialGradient(centerX, centerY, currentRadius * 0.8, centerX, centerY, currentRadius * 2);
        gradient.addColorStop(0, `rgba(59, 130, 246, ${0.05 + (bassAvg/255) * 0.1})`);
        gradient.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gradient;
        ctx.arc(centerX, centerY, width, 0, Math.PI * 2);
        ctx.fill();
    }

    // Static circle if paused
    if (!isPlaying) {
        ctx.beginPath();
        ctx.arc(centerX, centerY, baseRadius, 0, 2 * Math.PI);
        ctx.strokeStyle = 'rgba(59, 130, 246, 0.3)';
        ctx.lineWidth = 2;
        ctx.stroke();
        return;
    }

    // Draw Bars
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(rotationRef.current);

    const barCount = 140; 
    const step = (Math.PI * 2) / barCount;

    for (let i = 0; i < barCount; i++) {
        // Mirrored index logic
        // We want the low frequencies at the top (or bottom) and high frequencies meeting on the other side?
        // Let's do a classic mirrored look: Left side = 0->Max, Right side = 0->Max
        // Angle 0 is Right. 
        // Index 0..N/2 maps to Data 0..L
        // Index N..N/2 maps to Data 0..L
        
        let frequencyIndex;
        if (i < barCount / 2) {
             // 0 to 70 maps to 0 to bufferLength * 0.75
             frequencyIndex = Math.floor((i / (barCount / 2)) * (bufferLength * 0.75));
        } else {
             // 140 down to 70 maps to 0 to bufferLength * 0.75
             frequencyIndex = Math.floor(((barCount - i) / (barCount / 2)) * (bufferLength * 0.75));
        }
        
        // Clamp
        if (frequencyIndex >= bufferLength) frequencyIndex = bufferLength - 1;

        const value = dataArray[frequencyIndex] || 0;
        const percent = value / 255;
        
        // Non-linear height for better visual punch
        const height = maxBarHeight * (percent * percent * 0.8 + percent * 0.2); 

        // Dynamic Color
        // Bass (low index) = Blue/Purple
        // Treble (high index) = Cyan/White
        const hue = 220 - (percent * 40) + (Math.abs(i - barCount/2) / (barCount/2) * 60); 
        // 220 is Blue. 
        
        const x = 0;
        const y = -currentRadius; // Start at top of the circle radius (relative to rotation)

        ctx.save();
        ctx.rotate(i * step);
        
        ctx.beginPath();
        ctx.strokeStyle = `hsl(${hue}, ${70 + percent * 30}%, ${50 + percent * 20}%)`;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.moveTo(0, -currentRadius - 5); // Slight gap
        ctx.lineTo(0, -currentRadius - 5 - height);
        ctx.stroke();

        // Reflection / Inner bar (optional, Poweramp style often has dots or inner lines)
        if (value > 150) {
             ctx.beginPath();
             ctx.strokeStyle = `rgba(255, 255, 255, ${percent * 0.5})`;
             ctx.moveTo(0, -currentRadius + 5);
             ctx.lineTo(0, -currentRadius + 15);
             ctx.stroke();
        }

        ctx.restore();
    }

    ctx.restore();
    
    // Only continue animation loop if playing
    if (isPlaying) {
        requestRef.current = requestAnimationFrame(draw);
    }
  };

  useEffect(() => {
    // Initial draw or restart loop
    draw();
    
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analyser, isPlaying]);

  return (
    <canvas 
      ref={canvasRef} 
      width={800} 
      height={800} 
      className="w-full h-full object-contain pointer-events-none opacity-80"
    />
  );
};

export default Visualizer;