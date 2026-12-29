import type { PropsWithChildren } from 'react'
import { Suspense } from 'react'

import { Header } from '@/components/header'
import { MobileNavigation } from '@/components/navigation'
import { PageHeader } from '@/components/page-header'
import { SheetProvider } from '@/providers/sheet-provider'

const DashboardLayout = ({ children }: PropsWithChildren) => {
    return (
        <>
            <Header />
            <main className="mx-auto w-full max-w-screen-2xl px-4 pb-28 lg:pb-12 lg:px-8">
                {/* Dashboard pages read useSearchParams(); the boundary keeps them
                    prerenderable now that Clerk no longer forces dynamic rendering. */}
                <Suspense>
                    <PageHeader />
                    {children}
                </Suspense>
            </main>
            <MobileNavigation />
            <SheetProvider />
        </>
    )
}

export default DashboardLayout
