import { SearchX } from 'lucide-react'
import Link from 'next/link'

import { MessagePage } from '@/components/message-page'
import { Button } from '@/components/ui/button'

const NotFound = () => (
    <MessagePage
        icon={SearchX}
        title="Page not found"
        description="The address may be wrong, or the page was removed."
        action={
            <Button asChild>
                <Link href="/">Open the overview</Link>
            </Button>
        }
    />
)

export default NotFound
