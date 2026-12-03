import { once } from 'node:events'
import { open, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

async function* readRecords(file) {
    let handle
    try {
        handle = await open(file)
    } catch (error) {
        if (error.code === 'ENOENT') return
        throw error
    }

    try {
        let lineNumber = 0
        for await (const line of handle.readLines()) {
            lineNumber++
            if (!line.trim()) continue

            try {
                const record = JSON.parse(line)
                if (record?.version !== 1 || typeof record.url !== 'string') {
                    throw new Error('expected a version 1 record with a URL')
                }
                yield { record, url: new URL(record.url) }
            } catch (error) {
                throw new Error(`${file}:${lineNumber}: ${error.message}`)
            }
        }
    } finally {
        await handle.close()
    }
}

async function exportRun(directory) {
    const manifestFile = path.join(directory, 'manifest.json')
    const manifest = JSON.parse(await readFile(manifestFile, 'utf8'))
    const started = Date.parse(manifest?.started)

    if (manifest?.version !== 1 || !Array.isArray(manifest.targets) || !Number.isFinite(started)) {
        throw new Error(`${manifestFile}: expected a version 1 manifest with targets and a start time`)
    }

    // Collector records no individual observation times.
    const observedAt = new Date(started).toISOString()
    const targets = manifest.targets
        .map(target => new URL(target).hostname.replace(/\.$/, ''))
        .sort((a, b) => b.length - a.length)

    const results = new Map()
    const sources = [
        ['observations.jsonl', () => ({ record_type: 'page' })],
        ['responses.jsonl', record => ({
            record_type: record.type || 'response',
            status_code: record.status,
            content_type: record.headers?.['content-type'],
            response_headers: record.headers && Object.entries(record.headers)
                .sort(([a], [b]) => a.localeCompare(b))
        })],
        ['artifacts.jsonl', record => ({
            record_type: record.type || 'artifact',
            reference: record.path
        })]
    ]

    for (const [filename, evidenceFields] of sources) {
        for await (const { record, url } of readRecords(path.join(directory, filename))) {
            if (url.protocol !== 'http:' && url.protocol !== 'https:') continue

            url.hash = ''
            url.username = ''
            url.password = ''

            const evidence = {
                source: 'collector',
                observed_at: observedAt,
                ...evidenceFields(record)
            }

            let result = results.get(url.href)
            if (!result) {
                const hostname = url.hostname.replace(/\.$/, '')
                const domain = targets.find(target =>
                    hostname === target || hostname.endsWith(`.${target}`)
                ) ?? hostname

                result = { schema_version: 1, domain, url: url.href, evidence: new Set() }
                results.set(url.href, result)
            }
            result.evidence.add(JSON.stringify(evidence))
        }
    }

    for (const result of results.values()) {
        const line = JSON.stringify({
            ...result,
            evidence: Array.from(result.evidence, entry => JSON.parse(entry))
        })
        if (!process.stdout.write(line + '\n')) {
            await once(process.stdout, 'drain')
        }
    }
}

const args = process.argv.slice(2)
const usage = 'Usage: node scripts/export-jsonl.js <run-directory>'

if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
    console.log(usage)
} else if (args.length !== 1) {
    console.error(usage)
    process.exitCode = 1
} else {
    try {
        await exportRun(args[0])
    } catch (error) {
        console.error(error.message)
        process.exitCode = 1
    }
}
