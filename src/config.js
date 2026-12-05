import fs from 'node:fs/promises'
import path from 'node:path'

export async function loadConfig(file) {
    const configPath = path.resolve(file)
    const content = await fs.readFile(configPath, 'utf8')
    const config = JSON.parse(content)

    validateConfig(config)
    await validateChromiumPath(config, configPath)
    await validateSession(config, configPath)

    return config
}

function validateConfig(config) {
    if (config === null || typeof config !== 'object') {
        throw new Error('Invalid configuration: root must be an object')
    }

    if (config.version !== 1) {
        throw new Error('Invalid configuration: version must be 1')
    }

    if (!Array.isArray(config.targets) || config.targets.length === 0) {
        throw new Error(
            'Invalid configuration: targets must be a non-empty array'
        )
    }

    for (const target of config.targets) {
        validateTarget(target)
    }

    if (config.scope === null || typeof config.scope !== 'object') {
        throw new Error(
            'Invalid configuration: scope must be an object'
        )
    }

    validatePatterns(config.scope.include, 'scope.include', true)
    validatePatterns(config.scope.exclude, 'scope.exclude', false)
    validateHeaders(config.headers)
    validateRateLimit(config.rateLimit)
}

function validateTarget(target) {
    if (typeof target !== 'string') {
        throw new Error(
            'Invalid configuration: targets must contain strings'
        )
    }

    let url

    try {
        url = new URL(target)
    }
    catch {
        throw new Error(
            `Invalid configuration: target is not a valid URL: ${target}`
        )
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error(
            `Invalid configuration: target must use HTTP or HTTPS: ${target}`
        )
    }
}

function validatePatterns(patterns, name, required) {
    if (!Array.isArray(patterns)) {
        throw new Error(
            `Invalid configuration: ${name} must be an array`
        )
    }

    if (required && patterns.length === 0) {
        throw new Error(
            `Invalid configuration: ${name} must not be empty`
        )
    }

    for (const pattern of patterns) {
        if (typeof pattern !== 'string' || pattern.length === 0) {
            throw new Error(
                `Invalid configuration: ${name} contains an invalid entry`
            )
        }
    }
}

function validateHeaders(headers) {
    if (headers === undefined) {
        return
    }

    if (
        headers === null ||
        typeof headers !== 'object' ||
        Array.isArray(headers)
    ) {
        throw new Error(
            'Invalid configuration: headers must be an object'
        )
    }

    for (const [name, value] of Object.entries(headers)) {
        if (name.length === 0 || typeof value !== 'string') {
            throw new Error(
                'Invalid configuration: headers must contain string names and values'
            )
        }
    }
}

function validateRateLimit(rateLimit) {
    if (rateLimit === undefined) {
        return
    }

    if (
        rateLimit === null ||
        typeof rateLimit !== 'object' ||
        Array.isArray(rateLimit)
    ) {
        throw new Error(
            'Invalid configuration: rateLimit must be an object'
        )
    }

    const value = rateLimit.requestsPerSecond

    if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value <= 0
    ) {
        throw new Error(
            'Invalid configuration: rateLimit.requestsPerSecond must be a positive number'
        )
    }
}

async function validateSession(config, configPath) {
    const session = config.session

    if (session === undefined) {
        return
    }

    if (
        session === null ||
        typeof session !== 'object' ||
        Array.isArray(session)
    ) {
        throw new Error(
            'Invalid configuration: session must be an object'
        )
    }

    if (
        typeof session.authState !== 'string' ||
        session.authState.length === 0
    ) {
        throw new Error(
            'Invalid configuration: session.authState must be a non-empty string'
        )
    }

    const authStatePath = path.resolve(
        path.dirname(configPath),
        session.authState
    )

    try {
        const stat = await fs.stat(authStatePath)

        if (!stat.isFile()) {
            throw new Error('not a regular file')
        }

        await fs.access(authStatePath)
    } catch (error) {
        throw new Error(
            `Invalid configuration: cannot access session.authState file: ${authStatePath} (${error.message})`
        )
    }

    session.authState = authStatePath
}

async function validateChromiumPath(config, configPath) {
    if (config.chromiumPath === undefined) {
        return
    }

    if (
        typeof config.chromiumPath !== 'string' ||
        config.chromiumPath.trim().length === 0
    ) {
        throw new Error(
            'Invalid configuration: chromiumPath must be a non-empty string'
        )
    }

    const chromiumPath = path.resolve(
        path.dirname(configPath),
        config.chromiumPath
    )

    try {
        const stat = await fs.stat(chromiumPath)

        if (!stat.isFile()) {
            throw new Error('not a regular file')
        }

        await fs.access(chromiumPath, fs.constants.X_OK)
    } catch (error) {
        throw new Error(
            `Invalid configuration: cannot execute chromiumPath: ${chromiumPath} (${error.message})`
        )
    }

    config.chromiumPath = chromiumPath
}
