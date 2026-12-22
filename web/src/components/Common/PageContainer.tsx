import React from 'react';

export type PageContainerWidth = 'default' | 'narrow' | 'wide' | 'full';

export interface PageContainerProps {
    children: React.ReactNode;
    width?: PageContainerWidth;
    fullHeight?: boolean;
    className?: string;
    innerClassName?: string;
}

const WIDTH_CLASSES: Record<PageContainerWidth, string> = {
    default: 'max-w-[1560px]',
    narrow: 'max-w-5xl',
    wide: 'max-w-[1680px]',
    full: 'max-w-none',
};

export const PageContainer: React.FC<PageContainerProps> = ({
    children,
    width = 'default',
    fullHeight = false,
    className = '',
    innerClassName = '',
}) => {
    if (fullHeight) {
        return (
            <main
                className={`flex-1 bg-[#f8fafc] dark:bg-[#0b0d11] transition-colors duration-200 flex flex-col h-[calc(100vh-56px)] overflow-hidden font-sans ${className}`.trim()}
            >
                <div
                    className={`${WIDTH_CLASSES[width]} mx-auto w-full flex-1 flex flex-col min-h-0 px-4 sm:px-6 lg:px-8 py-6 gap-6 ${innerClassName}`.trim()}
                >
                    {children}
                </div>
            </main>
        );
    }

    return (
        <main
            className={`flex-1 bg-[#f8fafc] dark:bg-[#0b0d11] transition-colors duration-200 overflow-y-auto ${className}`.trim()}
        >
            <div
                className={`${WIDTH_CLASSES[width]} mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 md:py-8 space-y-6 ${innerClassName}`.trim()}
            >
                {children}
            </div>
        </main>
    );
};

export default PageContainer;
