import { useState } from 'react'
import { journeyStep, journeySteps } from './dispatchJourney'

export default function DispatchJourney({ booking, route }) {
  const active = journeyStep(booking, route)
  const [inspect, setInspect] = useState(null)
  const selected = inspect ?? active
  return <section className="dispatch-journey" aria-label="Hành trình">
    <h3>Hành trình</h3>
    <ol>{journeySteps.map(([label], index) => <li key={label} className={active === 6 || index < active ? 'done' : index === active ? 'active' : 'pending'}>
      <button type="button" onClick={() => setInspect(value => value === index ? null : index)}
        aria-current={index === active ? 'step' : undefined} aria-pressed={selected === index}
        aria-label={`${label}, ${active === 6 || index < active ? 'hoàn tất' : index === active ? 'đang thực hiện' : 'chưa thực hiện'}`}>
        <span>{active === 6 || index < active ? '✓' : index + 1}</span><strong>{label}</strong>
      </button>
    </li>)}</ol>
    {inspect !== null && <div className="dispatch-stage-description">
      <strong>{journeySteps[inspect][0]}</strong><p>{journeySteps[inspect][1]}</p>
    </div>}
  </section>
}
