import { WifiOff } from 'lucide-react'

import { MessagePage } from '@/components/message-page'
import { Button } from '@/components/ui/button'

// A plain link, because this page may be shown at any address.
const OfflinePage = () => (
    <MessagePage
        icon={WifiOff}
        title="You’re offline"
        description="This page isn’t on your device. Your overview and everything in it should be."
        action={
            <Button asChild>
                <a href="/">Open the overview</a>
            </Button>
        }
    />
)

export default OfflinePage
