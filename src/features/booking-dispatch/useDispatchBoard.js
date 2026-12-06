import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import useAuth from '../../hooks/useAuth'
import { driverSmartRouteService } from '../../services/driverSmartRouteService'
import { connectDispatchBoard, connectYardMonitor, getDispatchBoard, getDispatchBooking, setAutomaticAdmission } from './dispatchService'
import { ROLES } from '../../routes/routeConfig'

const queryOptions = {
  refetchInterval: 15000,
  refetchOnWindowFocus: true,
  staleTime: 10000,
  retry: false,
}

export function useDispatchBoard(date, filter, page, selection) {
  const { user } = useAuth()
  const session = user?.id || user?.username
  const queryClient = useQueryClient()
  const [connected, setConnected] = useState(false)
  const listKey = ['dispatch-board', session, 'list']
  const rootKey = ['dispatch-board', session]
  const board = useQuery({
    ...queryOptions, queryKey: [...rootKey, 'list', date, filter, page],
    queryFn: ({ signal }) => getDispatchBoard(date, filter, page, signal),
    placeholderData: (previousData, previousQuery) => {
      const [, previousSession, , previousDate, previousFilter] = previousQuery?.queryKey || []
      if (previousSession === session && previousDate === date && previousFilter === filter) return previousData
    },
  })
  const booking = useQuery({
    ...queryOptions, queryKey: [...rootKey, 'booking', date, selection],
    enabled: Boolean(selection),
    queryFn: ({ signal }) => getDispatchBooking(date, selection, signal),
  })
  const listed = selection && board.data?.bookings.find(item =>
    selection.bookingId ? item.id === selection.bookingId : item.bookingCode === selection.bookingCode)
  const selected = booking.error?.response?.status === 404 ? null : booking.data ?? listed
  const inYard = selected?.group === 'inside' || selected?.group === 'exited'
  const bookingId = selected?.id ?? selection?.bookingId
  // A deep link already identifies the booking. Start the route request alongside
  // the board and details unless the trip is known to be outside the yard.
  const canMonitor = [ROLES.DISPATCHER, ROLES.ADMINISTRATOR].includes(user?.role)
  const routeEnabled = canMonitor && Boolean(bookingId) && (inYard || (!selected && !booking.isError))
  const routes = useQuery({
    ...queryOptions, queryKey: [...rootKey, 'routes', bookingId],
    enabled: routeEnabled,
    staleTime: 0,
    queryFn: ({ signal }) => driverSmartRouteService.monitor(bookingId, signal),
  })

  useEffect(() => {
    let timer = null
    let dispatchConnected = false, yardConnected = false
    const onChange = () => {
      if (timer !== null) return
      timer = setTimeout(() => {
        timer = null
        void queryClient.invalidateQueries({ queryKey: ['dispatch-board', session] }, { cancelRefetch: false })
      }, 250)
    }
    const cleanup = connectDispatchBoard({
      onChange,
      onAdmissionChange: () => {
        void queryClient.invalidateQueries({ queryKey: ['dispatch-board', session, 'list'] }, { cancelRefetch: false })
      },
      onConnected: () => {
        setConnected(true)
        if (dispatchConnected) onChange()
        dispatchConnected = true
      },
      onDisconnected: () => setConnected(false),
    })
    const cleanupYard = connectYardMonitor(onChange, () => {
      if (yardConnected) onChange()
      yardConnected = true
    })
    return () => { clearTimeout(timer); cleanup(); cleanupYard() }
  }, [queryClient, session])

  return {
    data: board.data, loading: board.isPending || board.isPlaceholderData, error: board.error?.message, connected,
    selected, detailsLoading: booking.isLoading && !selected, detailError: booking.error?.message,
    routes: inYard ? routes.data?.routes || [] : [],
    routesLoading: inYard && routes.isLoading, routeError: inYard ? routes.error?.message : null,
    cacheBooking: item => {
      const key = [...rootKey, 'booking', date, { bookingId: item.id }]
      if ((queryClient.getQueryState(key)?.dataUpdatedAt || 0) <= board.dataUpdatedAt) {
        queryClient.setQueryData(key, item, { updatedAt: board.dataUpdatedAt })
      }
    },
    reload: () => queryClient.invalidateQueries({ queryKey: rootKey }, { cancelRefetch: false }),
    updateAutomatic: async enabled => {
      const settings = await setAutomaticAdmission(enabled)
      await queryClient.cancelQueries({ queryKey: listKey })
      queryClient.setQueriesData({ queryKey: listKey }, current =>
        current?.yard ? { ...current, yard: { ...current.yard, ...settings } } : current)
      void queryClient.invalidateQueries({ queryKey: listKey })
    },
  }
}
