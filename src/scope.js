export function isInScope(url, target) {
    const hostname = new URL(url).hostname
    const targetHostname = new URL(target).hostname

    return (
        hostname === targetHostname ||
        hostname.endsWith(`.${targetHostname}`)
    )
}

export function createScope({ include = [], exclude = [] }) {
    const excludedHosts = []
    const excludedSubstrings = []

    for (const pattern of exclude) {
        if (pattern.length > 2 && pattern.startsWith('*') && pattern.endsWith('*')) {
            excludedSubstrings.push(pattern.slice(1, -1))
        } else {
            excludedHosts.push(pattern)
        }
    }

    function match(hostname, pattern) {
        if (pattern.startsWith('*.')) {
            const suffix = pattern.slice(2)

            if (
                hostname.endsWith(`.${suffix}`) &&
                hostname !== suffix
            ) {
                return 1
            }

            return 0
        }

        return hostname === pattern ? 2 : 0
    }

    return {
        isAllowed(url) {
            const { hostname, pathname } = new URL(url)

            let includeSpecificity = 0
            let excludeSpecificity = 0

            for (const pattern of include) {
                includeSpecificity = Math.max(
                    includeSpecificity,
                    match(hostname, pattern)
                )
            }

            for (const pattern of excludedHosts) {
                excludeSpecificity = Math.max(
                    excludeSpecificity,
                    match(hostname, pattern)
                )
            }

            return (
                includeSpecificity > excludeSpecificity &&
                !excludedSubstrings.some(substring =>
                    hostname.includes(substring) || pathname.includes(substring)
                )
            )
        }
    }
}
