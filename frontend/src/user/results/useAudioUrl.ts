import { useQuery } from '@tanstack/react-query'
import { useCallback } from 'react'
import { api, type Schemas } from '../../api/http'

type AudioUrl = Schemas['AudioUrlOut']
const SAFETY_SEC = 60 // refresh the presigned URL a minute before it expires

/**
 * Presigned playback URL for a job's audio. It refetches itself once the URL is about to expire
 * (`isFresh()` lets the player check before seeking). `isError` covers 404 audio_unavailable too:
 * the UI then hides the player and shows timestamps as plain text.
 */
export function useAudioUrl(jobId: string) {
  const query = useQuery({
    queryKey: ['job-audio', jobId],
    queryFn: () => api<AudioUrl>(`/api/jobs/${jobId}/audio`),
    staleTime: (q) => Math.max(0, ((q.state.data?.expires_in ?? SAFETY_SEC) - SAFETY_SEC) * 1000),
    retry: false,
  })
  const { data, dataUpdatedAt, refetch } = query
  const isFresh = useCallback(
    () => !!data && Date.now() - dataUpdatedAt < Math.max(0, data.expires_in - SAFETY_SEC) * 1000,
    [data, dataUpdatedAt],
  )
  const refresh = useCallback(() => refetch(), [refetch])
  return { url: data?.url, isSuccess: query.isSuccess, isLoading: query.isPending, isError: query.isError, isFresh, refresh }
}
