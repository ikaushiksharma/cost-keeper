'use client'

import { TriangleAlert } from 'lucide-react'
import { useEffect } from 'react'

import { MessagePage } from '@/components/message-page'
import { Button } from '@/components/ui/button'

const ErrorPage = ({ error, retry }: { error: unknown; retry: () => void }) => {
    useEffect(() => console.error(error), [error])
    return (
        <MessagePage
            icon={TriangleAlert}
            title="Something went wrong"
            description="Your data is safe. Try again, and reload the page if it keeps happening."
            action={<Button onClick={retry}>Try again</Button>}
        />
    )
}

export default ErrorPage
