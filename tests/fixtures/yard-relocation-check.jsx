import React from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import YardMovementOperations from '../../src/pages/Yard/YardMovementOperations'
import '../../src/index.css'

createRoot(document.getElementById('root')).render(<MemoryRouter><YardMovementOperations /></MemoryRouter>)
