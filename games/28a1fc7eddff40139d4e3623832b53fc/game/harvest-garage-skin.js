(function () {
    "use strict";

    const parts = new URL("ui/garage/", document.baseURI);
    const progress = {};
    window.HarvestGarageSkin = Object.freeze({ report: () => ({ ...progress }) });
    const ink = new pc.Color(0.023, 0.18, 0.16);
    const cream = new pc.Color(1, 0.95, 0.82);

    async function sprite(app, name, border) {
        const source = new URL(name, parts);
        const cached = window.HarvestPanelArt?.sprite(app, source, border || [], [0.5, 0.5], border ? 2 : 1,
            border ? pc.SPRITE_RENDERMODE_SLICED : pc.SPRITE_RENDERMODE_SIMPLE);
        if (cached) {
            const rect = cached.atlas.frames[cached.frameKeys[0]].rect;
            return {ratio: rect.z / rect.w, asset: cached};
        }
        const image = new Image();
        image.src = source.href;
        await image.decode();
        const texture = new pc.Texture(app.graphicsDevice, { width: image.width, height: image.height, mipmaps: false });
        texture.setSource(image);
        const atlas = new pc.TextureAtlas();
        atlas.texture = texture;
        atlas.frames = { 0: {
            rect: new pc.Vec4(0, 0, image.width, image.height),
            pivot: new pc.Vec2(0.5, 0.5),
            border: new pc.Vec4(...(border || [0, 0, 0, 0])),
        } };
        return {
            ratio: image.width / image.height,
            asset: new pc.Sprite(app.graphicsDevice, {
                atlas, frameKeys: [0], pixelsPerUnit: border ? 2 : 1,
                renderMode: border ? pc.SPRITE_RENDERMODE_SLICED : pc.SPRITE_RENDERMODE_SIMPLE,
            }),
        };
    }

    function applyArt(entity, art) {
        entity.element.sprite = art.asset;
        entity.element.color = new pc.Color(1, 1, 1);
    }

    function responsiveArt(entity, portrait, landscape, unit, cornerScale) {
        const face = landscape || portrait;
        if (entity.element.sprite !== face.asset) applyArt(entity, face);
        entity.element.pixelsPerUnit = landscape ? 1 / (unit * cornerScale) : null;
    }

    function overlay(parent, name, art, index) {
        const entity = new pc.Entity(name);
        entity.addComponent("element", {type:"image",useInput:false,anchor:[0.5,0.5,0.5,0.5],pivot:[0.5,0.5]});
        parent.insertChild(entity,index);
        applyArt(entity,art);
        return entity;
    }

    function placement(entity, x, y, width, height, units) {
        const e=entity.element;
        e.width = units * width;
        e.height = units * height;
        entity.setLocalPosition(units*x,units*y,entity.getLocalPosition().z);
    }

    function contain(entity, art, x, y, width, height, units) {
        const fittedWidth = Math.min(width,height*art.ratio);
        placement(entity,x,y,fittedWidth,fittedWidth/art.ratio,units);
    }

    function font(entity, size, tone, units) {
        const e=entity.element;
        window.HarvestL10n?.styleModalText(e);
        e.autoWidth=false;
        e.autoHeight=false;
        e.wrapLines=false;
        e.color=tone;
        e.outlineThickness=0;
        e.maxFontSize=size*units;
        e.minFontSize=size*units*0.57;
        e.fontSize=size*units;
        e.autoFitWidth=true;
    }

    function addScrim(parent, name, index) {
        const entity = new pc.Entity(name);
        entity.addComponent("element", {
            type: "image", useInput: false, anchor: [0.5, 0.5, 0.5, 0.5],
            pivot: [0.5, 0.5], color: [0.015, 0.105, 0.14], opacity: 0.46,
        });
        parent.insertChild(entity, index);
        return entity;
    }

    function fitScrim(scrim, frame, device) {
        const ppu = scrim.element.screen?.screen?.scale * frame.width / device.width;
        if (!(ppu > 0)) return;
        scrim.setLocalPosition(0, 0, 0);
        const points = scrim.element.screenCorners;
        const centre = points[0].clone().add(points[2]).mulScalar(0.5);
        placement(scrim, frame.width * (0.5 - centre.x / device.width),
            frame.height * (0.5 - centre.y / device.height), frame.width + 2, frame.height + 2, 1 / ppu);
    }

    const titleBefore = (parent, key) => parent.children.find(node => node.name===key && node.element?.type==="text");
    const spriteWithId = (parent, ids) => parent.children.find(node=>ids.includes(node.element?.spriteAsset));

    function fitTouchArea(entity, frame, device) {
        if (!entity?.button) return;
        const element = entity.element;
        const corners = element.screenCorners;
        const nativeScale = pc.ElementInput.calculateScaleToScreen(element);
        const nativeWidth = 44.05 * device.width / frame.width;
        const nativeHeight = 44.05 * device.height / frame.height;
        const horizontal = Math.max(0, (nativeWidth - (corners[1].x - corners[0].x)) / (2 * nativeScale.x));
        const vertical = Math.max(0, (nativeHeight - (corners[3].y - corners[0].y)) / (2 * nativeScale.y));
        entity.button.hitPadding = new pc.Vec4(horizontal, vertical, horizontal, vertical);
    }

    function setup(app, ui, art) {
        const canvas = app.graphicsDevice.canvas;
        const panel = ui.close_button.parent;
        const backing = panel.children.find(node=>node.name==="Image" && node.element && !node.button);
        const title = titleBefore(panel,"Text");
        const skinsTitle = titleBefore(panel,"Skins");
        if (!backing || !title || !skinsTitle) return null;

        panel.element.opacity=0;
        const scrim = addScrim(panel, "GarageScrim", 0);
        applyArt(backing,art.panel);
        backing.element.opacity=1;
        const titleTile=overlay(panel,"GarageHeading",art.title,panel.children.indexOf(title));
        const dividerIndex = panel.children.indexOf(skinsTitle);
        const skinsDividerA = overlay(panel, "GarageSkinsDividerA", art.divider, dividerIndex);
        const skinsDividerB = overlay(panel, "GarageSkinsDividerB", art.divider, dividerIndex + 1);
        const skinsTile = overlay(panel, "GarageSkinsHeading", art.skinsTitle, dividerIndex + 2);
        const reset=ui.reset_progress_button, close=ui.close_button;
        const resetGlyph=reset.children.find(e=>e.element), closeGlyph=close.children.find(e=>e.element);
        applyArt(reset,art.resetPlate);
        applyArt(close,art.closePlate);
        applyArt(closeGlyph,art.cross);
        applyArt(resetGlyph,art.trash);

        const upgrade=["spread","capacity","speed"].map((id,index)=>{
            const card=ui[id+"_button"], coin=ui[id+"_button_yellow"], video=ui[id+"_ad_button"];
            const icon=spriteWithId(card,[239846351,239846352,239846353]);
            const amount=ui[id+"_text"];
            const bank=coin.children.find(child=>child.element?.type==="image");
            applyArt(card,art.serviceCard);
            applyArt(icon,art[id]);
            applyArt(coin,art.buy);
            applyArt(bank,art.cash);
            applyArt(video,art.upgradeVideo);
            return { card,coin,video,icon,amount,bank,level:ui[id+"_lvl_text"],index,id };
        });
        const skins=Array.from({length:4},(_,index)=>{
            const tag="0"+(index+1);
            const card=ui["skin_"+tag+"_button"];
            const selected=ui["selected_"+tag];
            const icon=spriteWithId(card,[239846371,239846377,239846370,239846369]);
            const video=ui["skin_"+tag+"_ad_button"];
            applyArt(card,art.skinCard);
            applyArt(selected,art.selected);
            applyArt(icon,art["skin"+index]);
            if(video)applyArt(video,art.skinVideo);
            return { card,selected,icon,video,index };
        });

        return () => {
            const frame=canvas.getBoundingClientRect();
            const screen=panel.element.screen?.screen;
            const ppu=screen?.scale*frame.width/app.graphicsDevice.width;
            if (!(ppu>0) || !(frame.height>0)) return;
            const landscape=frame.width>frame.height;
            const area = window.HarvestHudPlacement.viewport(frame);
            const compact = landscape && area.height < 315;
            const layoutWidth = compact ? 660 : 390;
            // Preserve the two service groups, with cards and header sized independently.
            const shallow = compact && area.height < 164;
            const layoutHeight = landscape ? (shallow ? 176 : compact ? 236 : 480) : 690;
            const scale = Math.min(1.13, area.width / layoutWidth, area.height / layoutHeight);
            const u=scale/ppu;
            const tall=frame.height >= frame.width * 1.85;
            const x = (area.left - area.right) / (2 * ppu);
            const y = (frame.height * 0.5 - area.top - area.height * (landscape ? 0.50 : tall ? 0.522 : 0.53)) / ppu;
            panel.setLocalPosition(x,y,panel.getLocalPosition().z);
            // The existing buttons, price labels and ad visibility remain the gameplay owners.
            placement(scrim, -x, -y, (frame.width + 2) / ppu, (frame.height + 2) / ppu, 1);
            // Corners keep their proportions while straight edges follow the layout.
            const outerScale = shallow ? 0.44 : compact ? 0.51 : 0.57;
            const cardScale = shallow ? 0.40 : compact ? 0.48 : 0.53;
            responsiveArt(backing, art.panel, landscape && art.panelLandscape, u, outerScale);

            // The approved right-hand mock-up, measured in a 390-pixel-wide frame.
            placement(backing, tall ? -2.5 : 0, compact ? -3 : tall ? -6 : 5,
                compact ? 656 : tall ? 372 : 365, shallow ? 167 : compact ? 205 : tall ? 434 : 373, u);
            const titleY = shallow ? 49 : compact ? 76 : tall ? 189 : 171;
            const skinsY = compact ? titleY : tall ? -47 : -32;
            const titleX = compact ? -155 : 0;
            const skinsX = compact ? 161 : 0;
            contain(titleTile, art.title, titleX, titleY, compact ? 193 : tall ? 235 : 224, compact ? 46 : tall ? 68 : 62, u);
            font(title, compact ? 25 : tall ? 32 : 30, cream, u);
            placement(title, titleX, titleY + 1, compact ? 160 : 204, 52, u);
            skinsDividerA.enabled = skinsDividerB.enabled = !compact;
            placement(skinsDividerA, -108, skinsY, 100, 8, u);
            placement(skinsDividerB, 108, skinsY, 100, 8, u);
            contain(skinsTile, art.skinsTitle, skinsX, skinsY, 119, compact ? 40 : tall ? 38 : 31, u);
            font(skinsTitle, 22, cream, u);
            placement(skinsTitle, skinsX, skinsY + 1, 103, 31, u);
            const touch = Math.max(48, 44.05 / scale);
            const edge = compact ? 286 : 142;
            placement(reset, -edge, titleY, touch, touch * 1.13, u);
            placement(close, edge, titleY + (shallow ? 0 : 2), touch, touch * 1.12, u);
            contain(resetGlyph, art.trash, 0, 0, 26, 33, u);
            contain(closeGlyph, art.cross, 0, 0, 25, 28, u);

            for(const item of upgrade){
                const {card,coin,video,icon,amount,bank,level,index,id}=item;
                responsiveArt(card, art.serviceCard, landscape && art.serviceLandscape, u, cardScale);
                const cardX = compact ? -243 + index * 90 : (index - 1) * 105;
                const buttonY = shallow ? -26 : compact ? -34 : tall ? -52 : -43;
                placement(card, cardX, shallow ? -33 : compact ? -27 : tall ? 59 : 55, compact ? 84 : tall ? 104 : 102, shallow ? 92 : compact ? 126 : tall ? 167 : 140, u);
                placement(level, 0, shallow ? 32 : compact ? 45 : tall ? 63 : 55, 79, 22, u);
                font(level, 17, ink, u);
                const portraitIconY = { spread: 5, capacity: 13, speed: 9 };
                const iconY = shallow ? 7 : compact ? 10 : tall ? portraitIconY[id] : 7;
                const portraitIconWidth = { spread: 94, capacity: 97, speed: 103 };
                const iconWidth = compact ? 67 : tall ? portraitIconWidth[id] : 86;
                contain(icon, art[id], 0, iconY, iconWidth, shallow ? 28 : compact ? 42 : tall ? (id === "capacity" ? 79 : 77) : 62, u);
                contain(coin, art.buy, 0, buttonY, 67, shallow ? 34 : tall ? 38 : 35, u);
                contain(video, art.upgradeVideo, 0, buttonY, 64, shallow ? 29 : tall ? 44 : 35, u);
                // Anchor both children to the actual fitted price face, including in short landscape.
                const priceWidth = coin.element.width / u;
                const priceHeight = coin.element.height / u;
                contain(bank, art.cash, -priceWidth * 0.29, 0, priceWidth * 0.26, priceHeight * 0.55, u);
                placement(amount, priceWidth * 0.158, 0, priceWidth * 0.50, priceHeight * 0.68, u);
                amount.element.alignment = new pc.Vec2(0.5, 0.5);
                font(amount, shallow ? 16 : 17, cream, u);
                fitTouchArea(card, frame, app.graphicsDevice);
            }
            const portraitSkinCentres = [-125, -42, 40, 122];
            for(const {card,selected,icon,video,index} of skins){
                responsiveArt(card, art.skinCard, landscape && art.skinLandscape, u, cardScale);
                responsiveArt(selected, art.selected, landscape && art.selectedLandscape, u, cardScale);
                const cardX = compact ? 40 + index * 81 : tall ? portraitSkinCentres[index] : (index - 1.5) * 82;
                placement(card, cardX, shallow ? -33 : compact ? -27 : tall ? -134 : -107, compact ? 76 : tall ? 82 : 80, shallow ? 92 : compact ? 126 : tall ? 130 : 106, u);
                const iconY = compact ? 16 : tall ? 18 : 12;
                const iconWidth = compact ? 71 : tall ? 90 : 78;
                contain(icon, art["skin"+index], 0, iconY, iconWidth, shallow ? 46 : tall ? 80 : 65, u);
                placement(selected, 0, 1, compact ? 80 : tall ? 88 : 86, shallow ? 96 : compact ? 131 : tall ? 137 : 111, u);
                if (video) contain(video, art.skinVideo, 0, shallow ? -25 : compact ? -35 : tall ? -37 : -33, 49, shallow ? 25 : tall ? 35 : 30, u);
                fitTouchArea(card, frame, app.graphicsDevice);
            }
            progress.installed=true;
            progress.layout={width:frame.width,height:frame.height,scale,compact,upgrades:upgrade.map(item=>item.id),skins:skins.map(item=>item.index)};
        };
    }

    function resetControlArt(button, art, landscape, width, height, units, index) {
        const existing = button.children.find(node => node.name === "ResetControlFace");
        const face = existing || (landscape ? overlay(button, "ResetControlFace", art, index) : null);
        applyArt(button, art);
        button.element.opacity = landscape ? 0 : 1;
        if (!face) return;
        face.enabled = landscape;
        if (landscape) contain(face, art, 0, 0, width, height, units);
    }

    function fitResetPopup(popup, native, art, canvas, device) {
        const frame = canvas.getBoundingClientRect();
        const { width, height } = frame;
        const area = window.HarvestHudPlacement.viewport(frame);
        const pixelsPerUnit = popup.element.screen?.screen?.scale * width / device.width;
        if (!(pixelsPerUnit > 0) || !(height > 0)) return;
        const landscape = width > height;
        const compact = landscape && area.height < 245;
        const shallow = compact && area.height < 140;
        const panelHeight = landscape ? (shallow ? 174 : compact ? 240 : 375) : 680;
        const scale = Math.min(1.12, area.width / 390, area.height / panelHeight);
        const units = scale / pixelsPerUnit;
        const centreX = (area.left - area.right) / (2 * scale);
        const centreY = (height * 0.5 - area.top - area.height * (shallow ? 0.50 : 0.51)) / scale;
        placement(popup, centreX, centreY, shallow ? 377 : 325, shallow ? 164 : 191, units);
        responsiveArt(popup, art.resetPanel, landscape && art.panelLandscape, units, shallow ? 0.34 : 0.43);

        const warning = popup.children.find(node => node.name === "Image");
        const headline = titleBefore(popup, "Text");
        if (warning?.element && headline) {
            applyArt(warning, art.resetWarning);
            contain(warning, art.resetWarning, shallow ? -138 : 0, shallow ? 43 : compact ? 57 : 55, 48, 47, units);
            font(headline, 23, cream, units);
            headline.element.wrapLines = true;
            headline.element.autoFitHeight = true;
            placement(headline, shallow ? -2 : 0, shallow ? 43 : compact ? 9 : 11, shallow ? 220 : 284, shallow ? 50 : compact ? 40 : 46, units);
        }

        const touch = Math.max(49, 44 / scale);
        const close = native.close_pop_up_button;
        const oldCloseGlyph = close.children.find(node => node.name !== "ResetControlFace" && node.element?.type === "image");
        if (oldCloseGlyph) oldCloseGlyph.enabled = false;
        placement(close, shallow ? 151 : 126, shallow ? 43 : 81, touch, Math.max(48, 44 / scale), units);
        resetControlArt(close, art.resetClose, landscape, 49, 48, units, close.children.length);
        // Separate the two native hit areas without changing the confirmed colors.
        for (const [button, artwork, portraitX, landscapeX] of [
            [native.button_yes, art.resetConfirm, -69, -78],
            [native.button_no, art.resetCancel, 70, 78],
        ]) {
            placement(button, landscape ? landscapeX : portraitX, shallow ? -31 : -46, 133, Math.max(57, 44 / scale), units);
            resetControlArt(button, artwork, landscape, 133, 57, units, 0);
            const label = titleBefore(button, "Text");
            if (!label) continue;
            font(label, 25, cream, units);
            placement(label, 0, 1, 108, 38, units);
        }
        progress.resetLayout = { width, height, scale };
    }

    function install(app, art) {
        const canvas=app.graphicsDevice.canvas;
        let instance, reflow, last, resetPopup, resetScrim, resetViewport;
        // A reset tap can reopen the garage during the engine's touch click.
        // Suppress the browser's compatibility mouse click on the newly exposed button.
        canvas.addEventListener("touchend", event => {
            if (event.cancelable && window.UpgradeScreen?.instance?.reset_progress_popup?.enabled) {
                event.preventDefault();
            }
        }, { capture: true, passive: false });
        app.on("update",()=>{
            const current=window.UpgradeScreen?.instance;
            const popup=current?.close_pop_up_button?.parent;
            const open = Boolean(current?.cont?.enabled);
            if (!open && !popup?.enabled && !resetScrim?.enabled) {
                last = null;
                return;
            }
            const frame = canvas.getBoundingClientRect();
            const {top, right, bottom, left} = window.HarvestHudPlacement.viewport(frame);
            const key = [frame.width, frame.height, app.graphicsDevice.width, app.graphicsDevice.height,
                top, right, bottom, left].join(":");
            if (popup?.enabled) {
                if (resetPopup !== popup) {
                    resetScrim?.destroy();
                    resetScrim = addScrim(popup.parent, "ResetScrim", popup.parent.children.indexOf(popup));
                    resetPopup = popup;
                    resetViewport = undefined;
                }
                resetScrim.enabled = true;
                if (key !== resetViewport) {
                    fitScrim(resetScrim, canvas.getBoundingClientRect(), app.graphicsDevice);
                    fitResetPopup(popup, current, art, canvas, app.graphicsDevice);
                    resetViewport = key;
                }
            } else if (resetScrim) {
                resetScrim.enabled = false;
            }
            if(!open){
                last=null;
                return;
            }
            if(instance!==current){
                reflow=setup(app,current,art);
                if(!reflow)return;
                instance=current;
            }
            if(last!==key){
                reflow();
                last=key;
            }
        });
    }

    const deadline=performance.now()+60000;
    (function wait(){
        const app=window.pc?.Application?.getApplication();
        if(!app || !window.UpgradeScreen?.instance){if(performance.now()<deadline)setTimeout(wait,150);return;}
        const art={
            resetPanel:["../reset-confirm/v44/frame.webp"], resetWarning:["../reset-confirm/v44/warn.webp"],
            resetClose:["../reset-confirm/v44/close.webp"],
            resetConfirm:["../reset-confirm/v44/confirm.webp"], resetCancel:["../reset-confirm/v44/cancel.webp"],
            panel:["v40/frame.webp"], title:["v40/heading.webp"], skinsTitle:["v40/skins-heading.webp"],
            panelLandscape:["v122/panel.webp",[112,77,112,118]],
            serviceLandscape:["v122/upgrade-card.webp",[39,42,39,42]],
            skinLandscape:["v122/skin-card.webp",[38,41,38,42]],
            selectedLandscape:["v122/selection.webp",[42,40,42,45]],
            serviceCard:["v40/upgrade-card.webp"], skinCard:["v40/skin-card.webp"], divider:["v40/divider.webp"],
            resetPlate:["v40/reset-plate.webp"], closePlate:["v40/close-plate.webp"],
            selected:["v40/selected.webp"], trash:["v40/reset-glyph.webp"], cross:["v40/close-glyph.webp"],
            buy:["../seed-shop/v119/price-ready.webp"], cash:["../hud-upper-v3/assets/v38/cash-stack.png"],
            upgradeVideo:["v40/upgrade-video.webp"], skinVideo:["v40/skin-video.webp"],
            spread:["spread.webp"], capacity:["capacity.webp"], speed:["speed.webp"],
            skin0:["skin0.webp"],skin1:["skin1.webp"],skin2:["skin2.webp"],skin3:["skin3.webp"],
        };
        Promise.all(Object.entries(art).map(async ([name,args])=>{
            const kind = {upgradeVideo: "upgrade", skinVideo: "skin"}[name];
            if (kind) {
                try {
                    const asset = await window.HarvestVideoArt.sprite(app, kind, new URL(args[0], parts));
                    const rect = asset.atlas.frames[asset.frameKeys[0]].rect;
                    return [name, {asset, ratio: rect.w / rect.z}];
                } catch { /* retain the original control art */ }
            }
            return [name, await sprite(app,...args)];
        }))
            .then(items=>install(app,Object.fromEntries(items)))
            .catch(error=>{progress.error=error.message;});
    })();
})();
