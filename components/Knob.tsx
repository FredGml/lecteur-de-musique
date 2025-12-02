import React, { useState, useEffect, useRef } from 'react';

interface KnobProps {
  value: number;
  min: number;
  max: number;
  onChange: (val: number) => void;
  label: string;
  size?: number;
  color?: string;
}

const Knob: React.FC<KnobProps> = ({ value, min, max, onChange, label, size = 80, color = 'blue' }) => {
  const [isDragging, setIsDragging] = useState(false);
  const knobRef = useRef<HTMLDivElement>(null);

  // Convert value to degrees (approx -135 to 135)
  const range = max - min;
  const percentage = (value - min) / range;
  const angle = -135 + (percentage * 270);

  const handleStart = () => setIsDragging(true);
  const handleEnd = () => setIsDragging(false);

  const handleMove = (clientY: number) => {
    if (!isDragging || !knobRef.current) return;
    
    // Simple vertical drag for value change implementation
    // A more complex implementation would use atan2 for radial drag
    const sensitivity = 0.01; 
    const delta =  (knobRef.current.getBoundingClientRect().top - clientY) * sensitivity; // Inverted Y for intuitive drag
    
    let newValue = value + (delta * range);
    newValue = Math.max(min, Math.min(max, newValue));
    
    onChange(newValue);
  };

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => handleMove(e.clientY);
    const onTouchMove = (e: TouchEvent) => handleMove(e.touches[0].clientY);
    const onMouseUp = handleEnd;
    const onTouchEnd = handleEnd;

    if (isDragging) {
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('touchmove', onTouchMove);
      window.addEventListener('mouseup', onMouseUp);
      window.addEventListener('touchend', onTouchEnd);
    }

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchend', onTouchEnd);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDragging, value]);

  const indicatorStyle = {
    transform: `rotate(${angle}deg)`,
  };

  // Color logic
  const activeColor = color === 'orange' ? 'text-orange-500 border-orange-500' : 'text-blue-500 border-blue-500';
  const glowColor = color === 'orange' ? 'shadow-orange-500/50' : 'shadow-blue-500/50';

  return (
    <div className="flex flex-col items-center justify-center gap-2 select-none">
      <div 
        ref={knobRef}
        onMouseDown={handleStart}
        onTouchStart={handleStart}
        className={`relative rounded-full knob-shadow bg-slate-800 cursor-ns-resize flex items-center justify-center active:scale-95 transition-transform duration-75`}
        style={{ width: size, height: size }}
      >
        {/* Outer Ring / Track */}
        <div className="absolute w-[90%] h-[90%] rounded-full border border-slate-700/50"></div>
        
        {/* The rotating part */}
        <div 
            className="w-[70%] h-[70%] rounded-full knob-inner-shadow bg-slate-900 relative"
            style={indicatorStyle}
        >
            {/* The Dot */}
            <div className={`absolute top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full ${color === 'orange' ? 'bg-orange-500' : 'bg-blue-500'} shadow-[0_0_10px_currentColor]`}></div>
        </div>

        {/* Value Text Overlay (Optional) */}
        {isDragging && (
           <div className="absolute inset-0 flex items-center justify-center bg-black/60 rounded-full text-white font-tech text-xs">
             {value.toFixed(1)}
           </div>
        )}
      </div>
      <span className={`text-xs font-bold tracking-wider ${isDragging ? activeColor : 'text-slate-500'}`}>
        {label.toUpperCase()}
      </span>
    </div>
  );
};

export default Knob;