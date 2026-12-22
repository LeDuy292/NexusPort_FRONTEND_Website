import { useState } from 'react'
import { journeyStep, journeySteps } from './dispatchJourney'

export default function DispatchJourney({ booking, route }) {
  const active = journeyStep(booking, route)
  const completed = active === journeySteps.length - 1
  const [inspect, setInspect] = useState(null)
  const selected = inspect ?? active
  return <section className="dispatch-journey" aria-label="Hành trình">
    <h3>Hành trình</h3>
    <ol>{journeySteps.map(([label], index) => <li key={label} className={completed || index < active ? 'done' : index === active ? 'active' : 'pending'}>
      <button type="button" onClick={() => setInspect(value => value === index ? null : index)}
        aria-current={index === active ? 'step' : undefined} aria-pressed={selected === index}
        aria-label={`${label}, ${completed || index < active ? 'hoàn tất' : index === active ? 'đang thực hiện' : 'chưa thực hiện'}`}>
        <span>{completed || index < active ? '✓' : index + 1}</span><strong>{label}</strong>
      </button>
    </li>)}</ol>
    {inspect !== null && <div className="dispatch-stage-description">
      <strong>{journeySteps[inspect][0]}</strong><p>{journeySteps[inspect][1]}</p>
    </div>}
  </section>
}
