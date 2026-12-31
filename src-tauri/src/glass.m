#import <AppKit/AppKit.h>
#import <objc/runtime.h>

// Visual layer only. WebKit retains pointer, keyboard and accessibility handling.
@interface BonsaiGlassHost : NSView
@end
@implementation BonsaiGlassHost
- (NSView *)hitTest:(NSPoint)point { return nil; }
- (BOOL)isAccessibilityElement { return NO; }
- (NSArray *)accessibilityChildren { return @[]; }
@end

static char hostKey;
void bonsai_glass(void *raw, const double *frames) {
#if __MAC_OS_X_VERSION_MAX_ALLOWED >= 260000
    if (@available(macOS 26, *)) {
        NSView *web = (__bridge NSView *)raw;
        BonsaiGlassHost *host = objc_getAssociatedObject(web, &hostKey);
        if (!frames) {
            [host removeFromSuperview];
            objc_setAssociatedObject(web, &hostKey, nil, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
            return;
        }
        if (!host) {
            host = [[BonsaiGlassHost alloc] initWithFrame:web.bounds];
            host.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            host.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
            [web addSubview:host positioned:NSWindowAbove relativeTo:nil];
            objc_setAssociatedObject(web, &hostKey, host, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
            for (NSString *symbol in @[@"sidebar.left", @"paperclip", @"arrow.up", @"stop.fill"]) {
                NSGlassEffectView *glass = [NSGlassEffectView new];
                NSImageView *image = [NSImageView new];
                image.image = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:nil];
                image.contentTintColor = NSColor.whiteColor;
                image.imageScaling = NSImageScaleNone;
                glass.contentView = image;
                [host addSubview:glass];
            }
        }
        for (NSUInteger i = 0; i < 4; i++) {
            const double *f = frames + 4*i;
            NSGlassEffectView *glass = (NSGlassEffectView *)host.subviews[i];
            glass.hidden = f[2] <= 0 || f[3] <= 0;
            if (glass.hidden) continue;
            glass.cornerRadius = f[3]/2;
            glass.frame = NSMakeRect(f[0], NSHeight(host.bounds)-f[1]-f[3], f[2], f[3]);
        }
    }
#endif
}

bool bonsai_has_glass(void) {
#if __MAC_OS_X_VERSION_MAX_ALLOWED >= 260000
    if (@available(macOS 26, *)) return true;
#endif
    return false;
}
