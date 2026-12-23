import { useEffect, useState } from 'react'
import { movementElapsedSeconds } from '../../features/yard-design/movementTiming'

// Only this small display renders each second, not the full operations page.
export default function MovementTimer({ startTime, running }) {
  const [seconds, setSeconds] = useState(() => movementElapsedSeconds(startTime))
  useEffect(() => {
    setSeconds(movementElapsedSeconds(startTime))
    if (!running) return
    const timer = setInterval(() => setSeconds(movementElapsedSeconds(startTime)), 1000)
    return () => clearInterval(timer)
  }, [startTime, running])
  return <>{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</>
}
