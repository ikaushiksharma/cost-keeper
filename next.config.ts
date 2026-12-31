import { withSerwist } from '@serwist/turbopack'
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
    agentRules: false,
    // ... other options you like
}

export default withSerwist(nextConfig)
