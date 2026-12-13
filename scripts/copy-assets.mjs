import { cpSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

for (const dir of ['nodes/Pixelloom', 'credentials']) {
	for (const file of readdirSync(dir)) {
		if (file.endsWith('.svg') || file.endsWith('.node.json')) cpSync(join(dir, file), join('dist', dir, file));
	}
}
