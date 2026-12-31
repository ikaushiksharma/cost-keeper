import { expect, test } from 'bun:test'
import { QueryClient, QueryObserver } from '@tanstack/react-query'

import { forgetAnswers } from '@/features/offline/forget-answers'

test('signing in as someone else leaves nothing of the last person', async () => {
    const client = new QueryClient()
    let person = 'first'
    const summary = {
        queryKey: ['summary'],
        staleTime: 60_000,
        initialData: () => (person === 'first' ? 'first' : undefined),
        queryFn: async () => person,
    }
    const observer = new QueryObserver<string>(client, summary)
    const seen: (string | undefined)[] = []
    const stop = observer.subscribe(({ data }) => seen.push(data))
    client.setQueryData(['goals'], 'first')
    expect(observer.getCurrentResult().data).toBe('first')

    person = 'second'
    const done = forgetAnswers(client)
    expect(observer.getCurrentResult().data).toBeUndefined()
    expect(client.getQueryData(['goals'])).toBeUndefined()
    await done
    expect(observer.getCurrentResult().data).toBe('second')
    expect(seen).not.toContain('first')
    stop()
    client.clear()
})
