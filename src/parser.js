import fs from 'fs/promises';
import path from 'path';

/**
 * Reads and parses the given package.json files.
 * Filters out projects without any scripts.
 */
export async function parseProjects(packagePaths) {
    const parsedProjects = [];
    
    for (const pkgPath of packagePaths) {
        try {
            const content = await fs.readFile(pkgPath, 'utf-8');
            const data = JSON.parse(content);
            
            if (data.scripts && Object.keys(data.scripts).length > 0) {
                // Always use folder name as display name — the npm package name
                // (data.name) is often stale or copied from a template, so two
                // different projects can end up with the same name.
                parsedProjects.push({
                    name: path.basename(path.dirname(pkgPath)),
                    path: path.dirname(pkgPath),
                    scripts: data.scripts,
                    engines: data.engines || {}
                });
            }
        } catch (err) {
            // Ignore unparseable package.json files
        }
    }
    
    // Sort projects alphabetically
    return parsedProjects.sort((a, b) => a.name.localeCompare(b.name));
}
