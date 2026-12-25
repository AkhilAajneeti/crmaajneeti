import React, { useEffect, useState } from 'react';
import { HelpCircle } from 'lucide-react';
import ICONS from './appIconMap';

// Icons not in appIconMap come from the full lucide library, which is loaded
// on demand (its own chunk) the first time such a name is rendered.
let fullLibrary = null;
let fullLibraryPromise = null;
const loadFullLibrary = () => {
    if (!fullLibraryPromise) {
        fullLibraryPromise = import('./lucideAll')
            .then((mod) => {
                fullLibrary = mod;
                return mod;
            })
            .catch(() => {
                fullLibraryPromise = null;
                return null;
            });
    }
    return fullLibraryPromise;
};

const warned = new Set();

function Icon({
    name,
    size = 24,
    color = "currentColor",
    className = "",
    strokeWidth = 2,
    ...props
}) {
    const known = ICONS[name];
    const [, setLoaded] = useState(0);

    useEffect(() => {
        if (known || !name || fullLibrary) return;
        let alive = true;
        loadFullLibrary().then((lib) => {
            if (alive && lib?.[name]) setLoaded((n) => n + 1);
        });
        return () => {
            alive = false;
        };
    }, [name, known]);

    const IconComponent = known || fullLibrary?.[name];

    if (!known && name && import.meta.env?.DEV && fullLibrary?.[name] && !warned.has(name)) {
        warned.add(name);
        console.warn(`[AppIcon] "${name}" is not in appIconMap.js; add it to keep it in the main bundle.`);
    }

    if (!IconComponent) {
        return <HelpCircle size={size} color="gray" strokeWidth={strokeWidth} className={className} {...props} />;
    }

    return <IconComponent
        size={size}
        color={color}
        strokeWidth={strokeWidth}
        className={className}
        {...props}
    />;
}
export default Icon;
