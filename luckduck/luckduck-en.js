// Name: LuckDuck
// ID: LuckDuck
// Description: Universal block connections and shape manipulation.
// Version: 1.2
// License: MIT

(function (Scratch) {
    "use strict";

    if (!Scratch.extensions.unsandboxed) {
        throw new Error("LuckDuck requires unsandboxed mode.");
    }

    let vm = Scratch.vm;
    let runtime = vm.runtime;
    let BT = Scratch.BlockType;
    let AT = Scratch.ArgumentType;

    let B = null;
    let mode = 0;
    let autoRepair = true;
    let preserveAppearance = true;

    let lastError = "";
    let lastBlockID = "";

    let initialized = false;
    let initialization = null;

    let originalShapes = new WeakMap();
    let originalChecks = new WeakMap();
    let extraPorts = new WeakMap();

    let modifiedBlocks = new Set();
    let portBlocks = new Set();
    let relaxedConnections = new Set();

    let disposedConnections = new WeakSet();
    let watchedWorkspaces = new WeakSet();
    let rendering = new WeakSet();
    let patched = new WeakMap();

    let managers = new Set();
    let repairingManagers = new WeakSet();

    let menu = null;
    let drag = null;
    let ghost = null;
    let selectedSource = null;

    let history = [];

    let statistics = {
        transformations: 0,
        forcedConnections: 0,
        addedPorts: 0,
        restorations: 0,
        markerRepairs: 0,
        coordinateRepairs: 0,
        blockedPreviews: 0,
        repairs: 0,
        errors: 0
    };

    let modeNames = [
        "Normal",
        "Typeless",
        "Absolute Chaos",
        "Morph"
    ];

    let shapes = [
        "reporter",
        "boolean",
        "command",
        "terminal",
        "hat",
        "cblock",
        "cterminal"
    ];

    let shapeLabels = {
        reporter: "Rounded reporter",
        boolean: "Hexagonal Boolean",
        command: "Stack block",
        terminal: "Cap block",
        hat: "Hat block",
        cblock: "C-shaped block",
        cterminal: "C-shaped cap block"
    };

    // =====================================
    // Utilities
    // =====================================

    function str(value) {
        return Scratch.Cast.toString(value);
    }

    function json(value) {
        return JSON.stringify(value);
    }

    function finite(value, fallback = 0) {
        return Number.isFinite(value)
            ? value
            : fallback;
    }

    function log(action, detail = {}) {
        history.push({
            time: Date.now(),
            action,
            ...detail
        });

        if (history.length > 200) {
            history.shift();
        }
    }

    function fail(error) {
        lastError = String(
            error?.message ?? error
        );

        statistics.errors++;

        log("error", {
            message: lastError
        });

        return false;
    }

    function safe(fn, fallback = "") {
        try {
            return fn();
        } catch (error) {
            fail(error);
            return fallback;
        }
    }

    function patch(proto, name, factory) {
        if (
            !proto ||
            typeof proto[name] !== "function"
        ) {
            return false;
        }

        let entries = patched.get(proto);

        if (!entries) {
            entries = new Map();
            patched.set(proto, entries);
        }

        if (entries.has(name)) {
            return true;
        }

        let original = proto[name];
        let wrapper = factory(original);

        proto[name] = wrapper;

        entries.set(name, {
            original,
            wrapper
        });

        return true;
    }

    // =====================================
    // Blockly discovery
    // =====================================

    async function getBlockly() {
        if (B) return B;

        let candidates = [];

        for (let name of [
            "getBlockly",
            "getBlocklyEagerly"
        ]) {
            try {
                if (
                    typeof Scratch.gui?.[name] ===
                    "function"
                ) {
                    candidates.push(
                        await Scratch.gui[name]()
                    );
                }
            } catch {}
        }

        candidates.push(
            globalThis.ScratchBlocks,
            globalThis.Blockly
        );

        for (let candidate of candidates) {
            for (let value of [
                candidate,
                candidate?.default,
                candidate?.ScratchBlocks
            ]) {
                if (
                    value &&
                    typeof value.getMainWorkspace ===
                        "function"
                ) {
                    B = value;
                    return B;
                }
            }
        }

        throw new Error(
            "Scratch Blocks API unavailable."
        );
    }

    function workspace() {
        return B?.getMainWorkspace?.() ?? null;
    }

    function selectedBlock() {
        return (
            B?.getSelected?.() ??
            B?.selected ??
            null
        );
    }

    function findBlock(id) {
        return workspace()?.getBlockById(
            str(id)
        ) ?? null;
    }

    function liveBlock(block) {
        return !!(
            block &&
            block.workspace &&
            !block.isDisposed?.()
        );
    }

    function sourceBlock(connection) {
        return (
            connection?.getSourceBlock?.() ??
            connection?.sourceBlock_ ??
            null
        );
    }

    function liveConnection(connection) {
        return !!(
            connection &&
            !disposedConnections.has(connection) &&
            liveBlock(sourceBlock(connection))
        );
    }

    function markerBlock(block) {
        return !!(
            block?.isInsertionMarker?.() ||
            block?.isInsertionMarker_
        );
    }

    function parentOf(block) {
        return (
            block?.getParent?.() ??
            block?.parentBlock_ ??
            null
        );
    }

    function isAncestor(ancestor, block) {
        let visited = new Set();

        while (
            block &&
            !visited.has(block)
        ) {
            if (block === ancestor) {
                return true;
            }

            visited.add(block);
            block = parentOf(block);
        }

        return false;
    }

    function checkBlock(block) {
        if (!liveBlock(block)) {
            throw new Error("Block unavailable.");
        }

        if (
            markerBlock(block) ||
            block.isShadow?.()
        ) {
            throw new Error(
                "Marker and shadow blocks cannot be modified."
            );
        }
    }

    function statementInputs(block) {
        return (block.inputList || [])
            .filter(input =>
                input.type === B.NEXT_STATEMENT ||
                input.connection?.type === B.NEXT_STATEMENT
            );
    }

    function connections(block) {
        return [
            block.outputConnection,
            block.previousConnection,
            block.nextConnection,

            ...(block.inputList || [])
                .map(input => input.connection)
        ].filter(Boolean);
    }

    function resetCache() {
        for (let target of runtime.targets || []) {
            target.blocks?.resetCache?.();
        }

        runtime.resetAllCaches?.();
    }

    // =====================================
    // Connection roles
    // =====================================

    function complementary(a, b) {
        if (!a || !b) return false;

        return (
            (
                a.type === B.INPUT_VALUE &&
                b.type === B.OUTPUT_VALUE
            ) ||
            (
                a.type === B.OUTPUT_VALUE &&
                b.type === B.INPUT_VALUE
            ) ||
            (
                a.type === B.NEXT_STATEMENT &&
                b.type === B.PREVIOUS_STATEMENT
            ) ||
            (
                a.type === B.PREVIOUS_STATEMENT &&
                b.type === B.NEXT_STATEMENT
            )
        );
    }

    function isValueConnection(connection) {
        return (
            connection?.type === B.INPUT_VALUE ||
            connection?.type === B.OUTPUT_VALUE
        );
    }

    // =====================================
    // Connection type management
    // =====================================

    function getCheck(connection) {
        if (!connection) return null;

        let check =
            typeof connection.getCheck === "function"
                ? connection.getCheck()
                : connection.check_;

        return Array.isArray(check)
            ? check.slice()
            : check ?? null;
    }

    function setCheck(connection, check) {
        if (!liveConnection(connection)) {
            return;
        }

        if (typeof connection.setCheck === "function") {
            connection.setCheck(check);
        } else {
            connection.check_ = check;
        }
    }

    function originalCheck(connection) {
        return originalChecks.has(connection)
            ? originalChecks.get(connection)
            : getCheck(connection);
    }

    function relax(connection) {
        if (
            !liveConnection(connection) ||
            markerBlock(sourceBlock(connection))
        ) {
            return;
        }

        if (!originalChecks.has(connection)) {
            originalChecks.set(
                connection,
                getCheck(connection)
            );
        }

        relaxedConnections.add(connection);

        if (getCheck(connection) !== null) {
            setCheck(connection, null);
        }
    }

    function restoreChecks() {
        for (let connection of relaxedConnections) {
            if (liveConnection(connection)) {
                safe(() => setCheck(
                    connection,
                    originalChecks.get(connection)
                ));
            }

            originalChecks.delete(connection);
        }

        relaxedConnections.clear();
    }

    function relaxBlock(block) {
        if (
            !liveBlock(block) ||
            markerBlock(block)
        ) {
            return;
        }

        for (let connection of connections(block)) {
            if (
                mode === 2 ||
                (
                    mode === 1 &&
                    isValueConnection(connection)
                )
            ) {
                relax(connection);
            }
        }
    }

    // =====================================
    // Coordinate protection
    // =====================================

    let lastPositions = new WeakMap();

    function validPoint(point) {
        return !!(
            point &&
            Number.isFinite(point.x) &&
            Number.isFinite(point.y)
        );
    }

    function blockPosition(block) {
        let point = safe(
            () => block.getRelativeToSurfaceXY(),
            null
        );

        if (validPoint(point)) {
            let result = {
                x: point.x,
                y: point.y
            };

            lastPositions.set(block, result);

            return result;
        }

        statistics.coordinateRepairs++;

        return lastPositions.get(block) ?? {
            x: 0,
            y: 0
        };
    }

    function validConnectionPosition(connection) {
        return !!(
            liveConnection(connection) &&
            Number.isFinite(connection.x_) &&
            Number.isFinite(connection.y_)
        );
    }

    function repairConnectionPosition(connection) {
        if (!liveConnection(connection)) {
            return false;
        }

        let block = sourceBlock(connection);
        let point = blockPosition(block);

        let offset = connection.offsetInBlock_;

        let x = point.x + finite(offset?.x);
        let y = point.y + finite(offset?.y);

        if (
            !Number.isFinite(connection.x_) ||
            !Number.isFinite(connection.y_)
        ) {
            statistics.coordinateRepairs++;

            connection.moveTo?.(x, y);
        }

        return validConnectionPosition(connection);
    }

    function installCoordinateHooks() {
        let proto =
            B.RenderedConnection?.prototype;

        patch(
            proto,
            "moveTo",

            original => function (x, y) {
                if (
                    !autoRepair ||
                    mode !== 2
                ) {
                    return original.call(this, x, y);
                }

                if (!liveConnection(this)) {
                    return;
                }

                if (
                    !Number.isFinite(x) ||
                    !Number.isFinite(y)
                ) {
                    statistics.coordinateRepairs++;

                    let point =
                        blockPosition(sourceBlock(this));

                    x = finite(
                        x,
                        finite(this.x_, point.x)
                    );

                    y = finite(
                        y,
                        finite(this.y_, point.y)
                    );
                }

                if (
                    !Number.isFinite(x) ||
                    !Number.isFinite(y)
                ) {
                    return;
                }

                return original.call(this, x, y);
            }
        );

        patch(
            proto,
            "setOffsetInBlock",

            original => function (x, y) {
                if (
                    autoRepair &&
                    mode === 2
                ) {
                    if (
                        !Number.isFinite(x) ||
                        !Number.isFinite(y)
                    ) {
                        statistics.coordinateRepairs++;

                        x = finite(
                            x,
                            finite(this.offsetInBlock_?.x)
                        );

                        y = finite(
                            y,
                            finite(this.offsetInBlock_?.y)
                        );
                    }
                }

                return original.call(this, x, y);
            }
        );

        patch(
            proto,
            "moveToOffset",

            original => function (point) {
                if (
                    autoRepair &&
                    mode === 2
                ) {
                    if (!validPoint(point)) {
                        point = blockPosition(
                            sourceBlock(this)
                        );
                    }

                    let offset = this.offsetInBlock_;

                    if (offset) {
                        offset.x = finite(offset.x);
                        offset.y = finite(offset.y);
                    }
                }

                return original.call(this, point);
            }
        );

        patch(
            proto,
            "tighten_",

            original => function (...args) {
                if (
                    !autoRepair ||
                    mode !== 2
                ) {
                    return original.apply(this, args);
                }

                let target = this.targetConnection;

                if (
                    !liveConnection(this) ||
                    !liveConnection(target)
                ) {
                    return;
                }

                if (
                    !validConnectionPosition(this) ||
                    !validConnectionPosition(target)
                ) {
                    repairConnectionPosition(this);
                    repairConnectionPosition(target);
                }

                if (
                    !validConnectionPosition(this) ||
                    !validConnectionPosition(target)
                ) {
                    statistics.coordinateRepairs++;
                    return;
                }

                let child = sourceBlock(target);
                let root = child?.getSvgRoot?.();

                if (!root) {
                    return;
                }

                let relative = safe(
                    () => B.utils.getRelativeXY(root),
                    null
                );

                if (!validPoint(relative)) {
                    statistics.coordinateRepairs++;
                    return;
                }

                return original.apply(this, args);
            }
        );

        patch(
            B.BlockSvg?.prototype,
            "moveBy",

            original => function (dx, dy) {
                if (
                    mode === 2 &&
                    autoRepair
                ) {
                    if (
                        !Number.isFinite(dx) ||
                        !Number.isFinite(dy)
                    ) {
                        statistics.coordinateRepairs++;

                        dx = finite(dx);
                        dy = finite(dy);
                    }
                }

                return original.call(this, dx, dy);
            }
        );
    }

    // =====================================
    // Insertion marker cleanup
    // =====================================

    function disconnect(connection) {
        if (
            liveConnection(connection) &&
            connection.targetConnection
        ) {
            connection.disconnect();
        }
    }

    function markerConnections(block) {
        if (
            !liveBlock(block) ||
            !markerBlock(block)
        ) {
            return [];
        }

        return connections(block);
    }

    function cleanupManager(manager) {
        if (
            !manager ||
            repairingManagers.has(manager)
        ) {
            return true;
        }

        repairingManagers.add(manager);

        let succeeded = true;

        let markerSet = new Set([
            manager.firstMarker_,
            manager.lastMarker_,
            sourceBlock(manager.markerConnection_)
        ].filter(block =>
            liveBlock(block) &&
            markerBlock(block)
        ));

        B.Events?.disable?.();

        try {
            for (let marker of markerSet) {
                let incoming =
                    marker.previousConnection
                        ?.targetConnection ??
                    marker.outputConnection
                        ?.targetConnection ??
                    null;

                let outgoing =
                    marker.nextConnection
                        ?.targetConnection ??
                    null;

                for (let c of markerConnections(marker)) {
                    if (c.targetConnection) {
                        try {
                            disconnect(c);

                            statistics.markerRepairs++;

                        } catch (error) {
                            fail(error);
                            succeeded = false;
                        }
                    }
                }

                // Restore an interrupted ordinary
                // statement chain if possible.

                if (
                    liveConnection(incoming) &&
                    liveConnection(outgoing) &&
                    !incoming.targetConnection &&
                    !outgoing.targetConnection &&
                    complementary(incoming, outgoing) &&
                    !markerBlock(sourceBlock(incoming)) &&
                    !markerBlock(sourceBlock(outgoing)) &&
                    !isAncestor(
                        sourceBlock(outgoing),
                        sourceBlock(incoming)
                    )
                ) {
                    safe(() =>
                        incoming.connect(outgoing)
                    );
                }

                if (
                    markerConnections(marker)
                        .some(c => c.targetConnection)
                ) {
                    succeeded = false;
                }

                marker.getSvgRoot?.()
                    ?.setAttribute(
                        "visibility",
                        "hidden"
                    );
            }

            if (
                manager.markerConnection_
                    ?.targetConnection
            ) {
                let c = manager.markerConnection_;

                if (
                    markerBlock(sourceBlock(c))
                ) {
                    safe(() => disconnect(c));
                }

                if (c.targetConnection) {
                    succeeded = false;
                }
            }

            if (succeeded) {
                manager.markerConnection_ = null;
            }

            manager.closestConnection_ = null;
            manager.localConnection_ = null;

            let highlighted =
                manager.highlightedBlock_;

            if (
                liveBlock(highlighted)
            ) {
                safe(() =>
                    highlighted.highlightForReplacement?.(
                        false
                    )
                );
            }

            manager.highlightedBlock_ = null;
            manager.highlightingBlock_ = false;

        } finally {
            B.Events?.enable?.();

            repairingManagers.delete(manager);
        }

        if (!succeeded) {
            lastError =
                "An insertion marker could not be safely disconnected.";
        }

        return succeeded;
    }

    function cleanupAllManagers() {
        for (let manager of managers) {
            safe(() => cleanupManager(manager));
        }
    }

    function installMarkerHooks() {
        let proto =
            B.InsertionMarkerManager?.prototype;

        if (!proto) {
            throw new Error(
                "InsertionMarkerManager API unavailable."
            );
        }

        // Disable ordinary connection previews
        // completely in Absolute Chaos mode.

        patch(
            proto,
            "update",

            original => function (
                delta,
                deleteArea
            ) {
                managers.add(this);

                if (mode !== 2) {
                    return original.call(
                        this,
                        delta,
                        deleteArea
                    );
                }

                if (
                    this.markerConnection_ ||
                    this.closestConnection_
                ) {
                    cleanupManager(this);
                }

                this.closestConnection_ = null;
                this.localConnection_ = null;

                // Retain native drag movement,
                // but disable automatic attachment
                // and drag-to-trash deletion.

                this.wouldDeleteBlock_ = false;

                statistics.blockedPreviews++;
            }
        );

        patch(
            proto,
            "applyConnections",

            original => function (...args) {
                if (mode !== 2) {
                    return original.apply(this, args);
                }

                cleanupManager(this);

                this.closestConnection_ = null;
                this.localConnection_ = null;
            }
        );

        patch(
            proto,
            "getCandidate_",

            original => function (...args) {
                if (mode === 2) {
                    return {
                        closest: null,
                        local: null,
                        radius: 0
                    };
                }

                return original.apply(this, args);
            }
        );

        for (let name of [
            "showInsertionMarker_",
            "maybeShowPreview_"
        ]) {
            patch(
                proto,
                name,

                original => function (...args) {
                    if (mode === 2) {
                        statistics.blockedPreviews++;
                        return;
                    }

                    return original.apply(this, args);
                }
            );
        }

        // Different Scratch Blocks versions
        // use different cleanup method names.

        for (let name of [
            "disconnectInsertionMarker_",
            "disconnectInsertionMarker",
            "hideInsertionMarker_"
        ]) {
            patch(
                proto,
                name,

                original => function (...args) {
                    if (mode !== 2) {
                        return original.apply(this, args);
                    }

                    return cleanupManager(this);
                }
            );
        }

        patch(
            proto,
            "dispose",

            original => function (...args) {
                if (mode === 2) {
                    cleanupManager(this);
                }

                managers.delete(this);

                return original.apply(this, args);
            }
        );
    }

    // =====================================
    // Shape detection
    // =====================================

    function actualShape(block) {
        if (!block) return "";

        if (block.outputConnection) {
            let check = originalCheck(
                block.outputConnection
            );

            let outputShape =
                block.getOutputShape?.() ??
                block.outputShape_;

            if (
                (
                    B.OUTPUT_SHAPE_HEXAGONAL !== undefined &&
                    outputShape === B.OUTPUT_SHAPE_HEXAGONAL
                ) ||
                check === "Boolean" ||
                (
                    Array.isArray(check) &&
                    check.includes("Boolean")
                )
            ) {
                return "boolean";
            }

            return "reporter";
        }

        if (statementInputs(block).length) {
            return block.nextConnection
                ? "cblock"
                : "cterminal";
        }

        if (
            block.previousConnection &&
            block.nextConnection
        ) {
            return "command";
        }

        if (block.previousConnection) {
            return "terminal";
        }

        if (block.nextConnection) {
            return "hat";
        }

        return "unknown";
    }

    function detectShape(block) {
        return (
            extraPorts.get(block)?.shape ??
            actualShape(block)
        );
    }

    // =====================================
    // Rendering
    // =====================================

    function render(block) {
        if (
            !liveBlock(block) ||
            markerBlock(block)
        ) {
            return;
        }

        safe(() => block.render?.(false));
    }

    function renderParents(block) {
        let visited = new Set();

        while (
            liveBlock(block) &&
            !visited.has(block)
        ) {
            visited.add(block);

            render(block);

            block = parentOf(block);
        }

        safe(() =>
            workspace()?.resizeContents?.()
        );
    }

    function moveAside(block, reference) {
        if (
            !liveBlock(block) ||
            parentOf(block)
        ) {
            return;
        }

        let a = blockPosition(block);
        let b = blockPosition(reference);

        safe(() =>
            block.moveBy(
                b.x +
                Math.max(
                    180,
                    finite(reference.width)
                ) +
                30 -
                a.x,

                b.y + 40 - a.y
            )
        );
    }

    // =====================================
    // Additional connection ports
    // =====================================

    function rememberPorts(block) {
        if (extraPorts.has(block)) {
            return extraPorts.get(block);
        }

        let entry = {
            shape: actualShape(block),

            added: new Map()
        };

        extraPorts.set(block, entry);
        portBlocks.add(block);

        return entry;
    }

    function portType(property) {
        switch (property) {
            case "outputConnection":
                return B.OUTPUT_VALUE;

            case "previousConnection":
                return B.PREVIOUS_STATEMENT;

            case "nextConnection":
                return B.NEXT_STATEMENT;

            default:
                throw new Error(
                    "Unknown connection port."
                );
        }
    }

    function createPort(block, property) {
        checkBlock(block);

        if (mode !== 2) {
            throw new Error(
                "Absolute Chaos mode required."
            );
        }

        portType(property);

        if (block[property]) {
            return block[property];
        }

        if (
            typeof block.makeConnection_ !== "function"
        ) {
            throw new Error(
                "Connection constructor unavailable."
            );
        }

        let entry = rememberPorts(block);

        let connection =
            block.makeConnection_(
                portType(property)
            );

        block[property] = connection;

        entry.added.set(
            property,
            connection
        );

        // Position before exposing the port
        // to any connection operation.

        positionExtraPorts(block);

        relax(connection);

        statistics.addedPorts++;

        log("addPort", {
            block: block.id,
            property
        });

        return connection;
    }

    function positionExtraPorts(block) {
        let entry = extraPorts.get(block);

        if (
            !entry ||
            !liveBlock(block)
        ) {
            return;
        }

        let point = blockPosition(block);

        let height = Math.max(
            24,
            finite(block.height, 40)
        );

        let notchX = finite(
            B.BlockSvg?.NOTCH_START_PADDING,
            12
        );

        let direction = block.RTL ? -1 : 1;

        for (
            let [property, connection]
            of entry.added
        ) {
            if (
                block[property] !== connection ||
                !liveConnection(connection)
            ) {
                continue;
            }

            let x = 0;
            let y = 0;

            if (property === "outputConnection") {
                y = height / 2;
            }

            if (property === "previousConnection") {
                x = notchX * direction;
            }

            if (property === "nextConnection") {
                x = notchX * direction;
                y = height;
            }

            x = finite(x);
            y = finite(y);

            connection.setOffsetInBlock?.(
                x,
                y
            );

            connection.moveTo?.(
                point.x + x,
                point.y + y
            );
        }
    }

    function installRenderPatch() {
        patch(
            B.BlockSvg?.prototype,
            "render",

            original => function (...args) {
                let entry =
                    extraPorts.get(this);

                if (
                    mode !== 2 ||
                    !entry ||
                    !preserveAppearance ||
                    rendering.has(this) ||
                    markerBlock(this)
                ) {
                    return original.apply(
                        this,
                        args
                    );
                }

                rendering.add(this);

                let hidden = [];

                try {
                    // Never hide a connected port.
                    // An attached port may be needed
                    // by the renderer to find parents.

                    for (
                        let [property, connection]
                        of entry.added
                    ) {
                        if (
                            this[property] === connection &&
                            !connection.targetConnection
                        ) {
                            hidden.push([
                                property,
                                connection
                            ]);

                            this[property] = null;
                        }
                    }

                    return original.call(this, false);

                } finally {
                    for (
                        let [property, connection]
                        of hidden
                    ) {
                        this[property] = connection;
                    }

                    rendering.delete(this);

                    safe(() =>
                        positionExtraPorts(this)
                    );
                }
            }
        );
    }

    function removeExtraPorts(block) {
        let entry = extraPorts.get(block);

        if (!entry) return;

        if (!liveBlock(block)) {
            extraPorts.delete(block);
            portBlocks.delete(block);
            return;
        }

        for (
            let [property, connection]
            of entry.added
        ) {
            if (block[property] !== connection) {
                continue;
            }

            let child =
                property === "nextConnection"
                    ? connection.targetBlock?.()
                    : null;

            disconnect(connection);

            if (connection.targetConnection) {
                throw new Error(
                    "Extra port remains connected."
                );
            }

            connection.dispose?.();

            block[property] = null;

            if (child) {
                moveAside(child, block);
            }
        }

        extraPorts.delete(block);
        portBlocks.delete(block);

        renderParents(block);
    }

    function removeAllExtraPorts() {
        for (let block of [...portBlocks]) {
            safe(() =>
                removeExtraPorts(block)
            );
        }
    }

    // =====================================
    // Forced connections
    // =====================================

    function disconnectParent(block) {
        disconnect(block.outputConnection);
        disconnect(block.previousConnection);
    }

    function destinationOf(parent, name) {
        name = str(name);

        if (
            name === "@next" ||
            name === "next"
        ) {
            return {
                connection: createPort(
                    parent,
                    "nextConnection"
                ),

                statement: true
            };
        }

        let input = parent.getInput?.(name);

        if (!input?.connection) {
            throw new Error(
                "Input not found: " + name
            );
        }

        return {
            connection: input.connection,

            statement:
                input.type === B.NEXT_STATEMENT ||
                input.connection.type === B.NEXT_STATEMENT
        };
    }

    function forceAttach(parent, name, child) {
        if (mode !== 2) {
            throw new Error(
                "Absolute Chaos mode required."
            );
        }

        checkBlock(parent);
        checkBlock(child);

        if (
            parent === child ||
            parent.workspace !== child.workspace ||
            isAncestor(child, parent)
        ) {
            throw new Error(
                "Circular connection rejected."
            );
        }

        cleanupAllManagers();

        let destination =
            destinationOf(parent, name);

        let target =
            destination.connection;

        let incoming =
            createPort(
                child,

                destination.statement
                    ? "previousConnection"
                    : "outputConnection"
            );

        if (!complementary(target, incoming)) {
            throw new Error(
                "Connection structures are incompatible."
            );
        }

        if (target.targetConnection === incoming) {
            return true;
        }

        let oldParent =
            parentOf(child);

        let oldIncoming = [
            child.outputConnection,
            child.previousConnection
        ].find(c => c?.targetConnection);

        let oldDestination =
            oldIncoming?.targetConnection ?? null;

        let existing =
            target.targetBlock?.() ?? null;

        let existingConnection =
            target.targetConnection ?? null;

        disconnectParent(child);

        if (
            existing &&
            !existing.isShadow?.()
        ) {
            disconnect(target);
        }

        relax(target);
        relax(incoming);

        positionExtraPorts(parent);
        positionExtraPorts(child);

        repairConnectionPosition(target);
        repairConnectionPosition(incoming);

        try {
            target.connect(incoming);

            if (
                target.targetConnection !== incoming
            ) {
                throw new Error(
                    "Connection did not complete."
                );
            }

        } catch (error) {
            safe(() => {
                if (
                    target.targetConnection === incoming
                ) {
                    disconnect(target);
                }
            });

            // Restore original connection roles,
            // rather than reconnecting the newly
            // generated port to the old parent.

            if (
                liveConnection(oldIncoming) &&
                liveConnection(oldDestination) &&
                !oldIncoming.targetConnection &&
                !oldDestination.targetConnection &&
                complementary(
                    oldIncoming,
                    oldDestination
                )
            ) {
                safe(() =>
                    oldDestination.connect(
                        oldIncoming
                    )
                );
            }

            if (
                liveConnection(existingConnection) &&
                !existingConnection.targetConnection &&
                !target.targetConnection &&
                complementary(
                    target,
                    existingConnection
                )
            ) {
                safe(() =>
                    target.connect(
                        existingConnection
                    )
                );
            }

            throw error;
        }

        if (
            existing &&
            existing !== child &&
            !existing.isShadow?.() &&
            !parentOf(existing)
        ) {
            moveAside(existing, parent);
        }

        renderParents(child);
        renderParents(parent);

        if (
            oldParent &&
            oldParent !== parent
        ) {
            renderParents(oldParent);
        }

        statistics.forcedConnections++;

        lastBlockID = child.id;

        resetCache();

        log("forceAttach", {
            parent: parent.id,
            child: child.id,
            input: name,
            shape: detectShape(child)
        });

        return true;
    }

    // =====================================
    // Morph mode
    // =====================================

    function rememberShape(block) {
        if (originalShapes.has(block)) {
            return;
        }

        originalShapes.set(block, {
            shape: actualShape(block),

            output: !!block.outputConnection,

            previous: !!block.previousConnection,

            next: !!block.nextConnection,

            outputCheck: originalCheck(
                block.outputConnection
            ),

            previousCheck: originalCheck(
                block.previousConnection
            ),

            nextCheck: originalCheck(
                block.nextConnection
            ),

            outputShape:
                block.getOutputShape?.() ??
                block.outputShape_,

            inputs:
                statementInputs(block).map(input => ({
                    name: input.name,

                    check:
                        originalCheck(input.connection),

                    child:
                        input.connection
                            ?.targetBlock?.() ?? null
                })),

            addedInputs: new Set(),

            detached: []
        });

        modifiedBlocks.add(block);
    }

    function clearExternalPorts(block) {
        disconnectParent(block);
        disconnect(block.nextConnection);

        block.setOutput(false);
        block.setPreviousStatement(false);
        block.setNextStatement(false);
    }

    function removeStatementInputs(block, record) {
        for (let input of statementInputs(block)) {
            let child =
                input.connection?.targetBlock?.();

            if (child) {
                disconnect(input.connection);

                record.detached.push({
                    name: input.name,
                    child
                });

                moveAside(child, block);
            }

            block.removeInput(input.name, true);
        }
    }

    function morph(block, shape) {
        checkBlock(block);

        if (
            mode !== 2 &&
            mode !== 3
        ) {
            throw new Error(
                "Morph mode required."
            );
        }

        if (!shapes.includes(shape)) {
            throw new Error(
                "Unknown shape: " + shape
            );
        }

        cleanupAllManagers();

        removeExtraPorts(block);

        rememberShape(block);

        let record =
            originalShapes.get(block);

        clearExternalPorts(block);

        let wantsC =
            shape === "cblock" ||
            shape === "cterminal";

        if (wantsC) {
            if (!statementInputs(block).length) {
                let name =
                    block.getInput("SUBSTACK")
                        ? "LuckDuck_SUBSTACK"
                        : "SUBSTACK";

                block.appendStatementInput(name);

                record.addedInputs.add(name);
            }
        } else {
            removeStatementInputs(
                block,
                record
            );
        }

        switch (shape) {
            case "reporter":

                block.setOutput(
                    true,
                    ["String", "Number"]
                );

                if (
                    B.OUTPUT_SHAPE_ROUND !== undefined
                ) {
                    block.setOutputShape?.(
                        B.OUTPUT_SHAPE_ROUND
                    );
                }

                break;

            case "boolean":

                block.setOutput(true, "Boolean");

                if (
                    B.OUTPUT_SHAPE_HEXAGONAL !== undefined
                ) {
                    block.setOutputShape?.(
                        B.OUTPUT_SHAPE_HEXAGONAL
                    );
                }

                break;

            case "command":
            case "cblock":

                block.setPreviousStatement(true);
                block.setNextStatement(true);

                break;

            case "terminal":
            case "cterminal":

                block.setPreviousStatement(true);

                break;

            case "hat":

                block.setNextStatement(true);

                break;
        }

        relaxBlock(block);

        renderParents(block);

        resetCache();

        statistics.transformations++;

        lastBlockID = block.id;

        log("morph", {
            block: block.id,
            shape
        });

        return true;
    }

    function restoreShape(block) {
        if (!liveBlock(block)) {
            return false;
        }

        removeExtraPorts(block);

        let record =
            originalShapes.get(block);

        if (!record) return false;

        clearExternalPorts(block);

        for (
            let name of record.addedInputs
        ) {
            if (
                record.inputs.some(
                    input => input.name === name
                )
            ) {
                continue;
            }

            let input = block.getInput(name);

            if (!input) continue;

            let child =
                input.connection?.targetBlock?.();

            if (child) {
                disconnect(input.connection);
                moveAside(child, block);
            }

            block.removeInput(name, true);
        }

        for (let input of record.inputs) {
            if (!block.getInput(input.name)) {
                block.appendStatementInput(
                    input.name
                ).setCheck?.(input.check);
            }
        }

        if (record.output) {
            block.setOutput(
                true,
                record.outputCheck
            );

            if (record.outputShape != null) {
                block.setOutputShape?.(
                    record.outputShape
                );
            }
        }

        if (record.previous) {
            block.setPreviousStatement(
                true,
                record.previousCheck
            );
        }

        if (record.next) {
            block.setNextStatement(
                true,
                record.nextCheck
            );
        }

        for (
            let entry of [
                ...record.inputs,
                ...record.detached
            ]
        ) {
            let input =
                block.getInput(entry.name);

            let child = entry.child;

            if (
                !input?.connection ||
                input.connection.targetConnection ||
                !liveBlock(child) ||
                parentOf(child) ||
                !child.previousConnection
            ) {
                continue;
            }

            safe(() =>
                input.connection.connect(
                    child.previousConnection
                )
            );
        }

        originalShapes.delete(block);
        modifiedBlocks.delete(block);

        relaxBlock(block);

        renderParents(block);

        statistics.restorations++;

        resetCache();

        return true;
    }

    function restoreAll() {
        cleanupAllManagers();
        removeAllExtraPorts();

        for (let block of [...modifiedBlocks]) {
            if (liveBlock(block)) {
                safe(() => restoreShape(block));
            } else {
                modifiedBlocks.delete(block);
            }
        }
    }

    // =====================================
    // Connection hooks
    // =====================================

    function installConnectionHooks() {
        patch(
            B.Connection?.prototype,
            "checkType_",

            original => function (other) {
                if (
                    !liveConnection(this) ||
                    !liveConnection(other)
                ) {
                    return false;
                }

                if (mode === 2) {
                    // Remove value type restrictions,
                    // but retain structural pairing.
                    // Extra ports handle the rest.

                    return complementary(this, other);
                }

                if (
                    mode === 1 &&
                    isValueConnection(this) &&
                    isValueConnection(other)
                ) {
                    return complementary(this, other);
                }

                return original.call(this, other);
            }
        );

        patch(
            B.Connection?.prototype,
            "dispose",

            original => function (...args) {
                let result =
                    original.apply(this, args);

                disposedConnections.add(this);

                relaxedConnections.delete(this);

                originalChecks.delete(this);

                return result;
            }
        );

        patch(
            B.RenderedConnection?.prototype,
            "closest",

            original => function (
                radius,
                delta
            ) {
                if (mode === 2) {
                    // No connection candidate searches
                    // while in Absolute Chaos mode.

                    return {
                        connection: null,
                        radius: finite(radius)
                    };
                }

                if (
                    autoRepair &&
                    (
                        !liveConnection(this) ||
                        !this.dbOpposite_
                    )
                ) {
                    statistics.repairs++;

                    return {
                        connection: null,
                        radius: finite(radius)
                    };
                }

                return original.call(
                    this,
                    radius,
                    delta
                );
            }
        );

        // Unlike V1.1, do not create ports
        // inside getMatchingConnection().
        //
        // Insertion markers must never acquire
        // LuckDuck's artificial connections.
    }

    // =====================================
    // Workspace scanning
    // =====================================

    function scanWorkspace(ws) {
        if (!ws) return;

        for (let block of ws.getAllBlocks(false)) {
            if (!markerBlock(block)) {
                relaxBlock(block);
            }
        }
    }

    function scanAll() {
        let ws = workspace();

        scanWorkspace(ws);

        scanWorkspace(
            ws?.getFlyout?.()
                ?.getWorkspace?.()
        );

        for (let block of [...portBlocks]) {
            if (!liveBlock(block)) {
                portBlocks.delete(block);
            }
        }

        for (let block of [...modifiedBlocks]) {
            if (!liveBlock(block)) {
                modifiedBlocks.delete(block);
            }
        }
    }

    let scanScheduled = false;

    function scheduleScan() {
        if (scanScheduled) return;

        scanScheduled = true;

        requestAnimationFrame(() => {
            scanScheduled = false;

            if (
                workspace()?.isDragging?.()
            ) {
                return;
            }

            safe(scanAll);
        });
    }

    function installWorkspaceHooks() {
        let ws = workspace();

        if (
            !ws ||
            watchedWorkspaces.has(ws)
        ) {
            return;
        }

        watchedWorkspaces.add(ws);

        ws.addChangeListener?.(event => {
            if (
                mode !== 1 &&
                mode !== 2
            ) {
                return;
            }

            if (
                event.type === "create" ||
                event.type === "move" ||
                event.type === "finished_loading"
            ) {
                scheduleScan();
            }
        });
    }

    // =====================================
    // Modes
    // =====================================

    function setMode(value) {
        let nextMode = Number(value);

        if (
            !Number.isInteger(nextMode) ||
            nextMode < 0 ||
            nextMode > 3
        ) {
            throw new Error("Invalid mode.");
        }

        if (workspace()?.isDragging?.()) {
            throw new Error(
                "Finish dragging before changing modes."
            );
        }

        closeMenu();
        cancelDrag();

        cleanupAllManagers();

        if (
            mode === 2 &&
            nextMode !== 2
        ) {
            removeAllExtraPorts();

            if (portBlocks.size) {
                throw new Error(
                    "Some extra ports could not be removed."
                );
            }
        }

        restoreChecks();

        mode = nextMode;

        if (mode === 0) {
            restoreAll();
        }

        if (mode === 1 || mode === 2) {
            scanAll();
        }

        log("mode", {
            mode,
            name: modeNames[mode]
        });

        return mode;
    }

    // =====================================
    // Block hit detection
    // =====================================

    function blockFromElement(element) {
        let ws = workspace();

        if (!ws || !element) {
            return null;
        }

        let node = element;

        while (
            node &&
            node !== document.body
        ) {
            for (let candidate of [
                node.tooltip,
                node.block_,
                node.__blocklyBlock
            ]) {
                if (
                    liveBlock(candidate) &&
                    candidate.workspace === ws &&
                    !markerBlock(candidate)
                ) {
                    return candidate;
                }
            }

            let id =
                node.getAttribute?.("data-id") ??
                node.getAttribute?.("data-block-id");

            if (id) {
                let block =
                    ws.getBlockById(id);

                if (
                    liveBlock(block) &&
                    !markerBlock(block)
                ) {
                    return block;
                }
            }

            node = node.parentNode;
        }

        let result = null;
        let maxDepth = -1;

        for (let block of ws.getAllBlocks(false)) {
            if (
                markerBlock(block) ||
                !block.getSvgRoot?.()
                    ?.contains(element)
            ) {
                continue;
            }

            let depth = 0;
            let parent = parentOf(block);

            let visited = new Set();

            while (
                parent &&
                !visited.has(parent)
            ) {
                visited.add(parent);

                depth++;

                parent = parentOf(parent);
            }

            if (depth > maxDepth) {
                maxDepth = depth;
                result = block;
            }
        }

        return result;
    }

    // =====================================
    // Menus
    // =====================================

    function closeMenu() {
        menu?.remove();
        menu = null;
    }

    function createMenu(x, y, title) {
        closeMenu();

        let element =
            document.createElement("div");

        menu = element;

        Object.assign(element.style, {
            position: "fixed",

            left: finite(x) + "px",
            top: finite(y) + "px",

            zIndex: "2147483647",

            minWidth: "240px",
            maxWidth: "350px",
            maxHeight: "85vh",

            overflowY: "auto",

            background: "#23251d",
            color: "#eeeeee",

            border: "1px solid #d0ac28",
            borderRadius: "9px",

            padding: "7px",

            boxShadow: "0 5px 25px #0007",

            fontFamily: "system-ui, sans-serif",
            fontSize: "13px"
        });

        document.body.appendChild(element);

        function heading(text) {
            let div =
                document.createElement("div");

            div.textContent = text;

            Object.assign(div.style, {
                padding: "8px",

                color: "#e9c344",

                fontWeight: "bold"
            });

            element.appendChild(div);
        }

        function item(text, callback) {
            let button =
                document.createElement("button");

            button.textContent = text;

            Object.assign(button.style, {
                display: "block",

                width: "100%",

                padding: "8px",

                border: "none",
                borderRadius: "4px",

                color: "#eeeeee",
                background: "transparent",

                textAlign: "left",
                cursor: "pointer"
            });

            button.onmouseenter = () => {
                button.style.background =
                    "#464938";
            };

            button.onmouseleave = () => {
                button.style.background =
                    "transparent";
            };

            button.onclick = event => {
                event.stopPropagation();

                closeMenu();

                safe(callback);
            };

            element.appendChild(button);
        }

        function separator() {
            let line =
                document.createElement("div");

            Object.assign(line.style, {
                height: "1px",
                background: "#55584a",
                margin: "5px"
            });

            element.appendChild(line);
        }

        function fit() {
            let rect =
                element.getBoundingClientRect();

            element.style.left =
                Math.max(
                    0,
                    Math.min(
                        x,
                        innerWidth - rect.width - 5
                    )
                ) + "px";

            element.style.top =
                Math.max(
                    0,
                    Math.min(
                        y,
                        innerHeight - rect.height - 5
                    )
                ) + "px";
        }

        heading(title);

        return {
            heading,
            item,
            separator,
            fit
        };
    }

    function chooseDestination(
        source,
        target,
        x,
        y
    ) {
        let ui = createMenu(
            x,
            y,
            "LuckDuck • Force connection"
        );

        ui.heading(
            detectShape(source) +
            " → " +
            target.type
        );

        ui.item(
            "Directly below this block",

            () => forceAttach(
                target,
                "@next",
                source
            )
        );

        for (let input of target.inputList || []) {
            if (!input.connection) {
                continue;
            }

            ui.item(
                (
                    input.type === B.NEXT_STATEMENT
                        ? "Statement input: "
                        : "Value input: "
                ) + input.name,

                () => forceAttach(
                    target,
                    input.name,
                    source
                )
            );
        }

        ui.separator();

        ui.item("Cancel", () => {});

        ui.fit();
    }

    function copyText(text) {
        navigator.clipboard
            ?.writeText(text)
            .catch(fail);
    }

    function openMenu(block, x, y) {
        checkBlock(block);

        let ui = createMenu(
            x,
            y,
            "LuckDuck V1.2"
        );

        ui.heading(
            modeNames[mode] +
            " / " +
            detectShape(block)
        );

        if (mode === 2) {
            ui.item(
                "Use this block as connection source",

                () => {
                    selectedSource = block;
                    lastBlockID = block.id;
                }
            );

            if (
                liveBlock(selectedSource) &&
                selectedSource !== block
            ) {
                ui.item(
                    "Connect selected block here",

                    () => chooseDestination(
                        selectedSource,
                        block,
                        x,
                        y
                    )
                );
            }

            ui.separator();

            for (let [property, title] of [
                ["outputConnection", "Value output"],
                ["previousConnection", "Previous connection"],
                ["nextConnection", "Next connection"]
            ]) {
                ui.item(
                    "Add " + title,

                    () => {
                        createPort(block, property);
                        renderParents(block);
                    }
                );
            }

            ui.item(
                "Remove extra connections",

                () => removeExtraPorts(block)
            );
        }

        if (
            mode === 2 ||
            mode === 3
        ) {
            ui.separator();

            for (let shape of shapes) {
                ui.item(
                    shapeLabels[shape],

                    () => morph(block, shape)
                );
            }
        }

        ui.separator();

        ui.item(
            "Restore original shape",

            () => restoreShape(block)
        );

        ui.item(
            "Copy block ID",

            () => copyText(block.id)
        );

        ui.item(
            "Copy opcode",

            () => copyText(block.type)
        );

        ui.item(
            "Repair editor",

            repairWorkspace
        );

        ui.separator();

        for (let i = 0; i < 4; i++) {
            ui.item(
                (mode === i ? "✓ " : "") +
                "Mode " + i +
                " — " + modeNames[i],

                () => setMode(i)
            );
        }

        ui.fit();
    }

    // =====================================
    // Custom drag
    // =====================================

    function cancelDrag() {
        drag = null;

        ghost?.remove();

        ghost = null;
    }

    function createGhost(block, x, y) {
        let div =
            document.createElement("div");

        Object.assign(div.style, {
            position: "fixed",

            left: finite(x) + "px",
            top: finite(y) + "px",

            padding: "10px 14px",

            background: "#d0ac28",
            color: "#272315",

            border: "2px dashed #695309",
            borderRadius: "8px",

            opacity: "0.85",

            pointerEvents: "none",

            zIndex: "2147483646",

            fontFamily: "system-ui, sans-serif",
            fontSize: "12px"
        });

        div.textContent =
            "CHAOS • " +
            detectShape(block) +
            " • " +
            block.type;

        document.body.appendChild(div);

        ghost = div;
    }

    function installPointerHandlers() {
        document.addEventListener(
            "pointerdown",

            event => {
                if (
                    mode !== 2 ||
                    !event.shiftKey ||
                    event.button !== 0 ||
                    menu?.contains(event.target)
                ) {
                    return;
                }

                let block =
                    blockFromElement(event.target);

                if (
                    !liveBlock(block) ||
                    block.isShadow?.() ||
                    block.isInFlyout ||
                    markerBlock(block)
                ) {
                    return;
                }

                event.preventDefault();
                event.stopImmediatePropagation();

                cleanupAllManagers();

                closeMenu();
                cancelDrag();

                drag = {
                    block,
                    pointerID: event.pointerId
                };

                createGhost(
                    block,
                    event.clientX + 12,
                    event.clientY + 12
                );
            },

            true
        );

        document.addEventListener(
            "mousedown",

            event => {
                if (
                    drag &&
                    event.button === 0
                ) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                }

                if (
                    event.button === 2 &&
                    event.shiftKey &&
                    blockFromElement(event.target)
                ) {
                    event.stopImmediatePropagation();
                }
            },

            true
        );

        document.addEventListener(
            "pointermove",

            event => {
                if (
                    !drag ||
                    drag.pointerID !== event.pointerId
                ) {
                    return;
                }

                event.preventDefault();
                event.stopImmediatePropagation();

                if (ghost) {
                    ghost.style.left =
                        event.clientX + 12 + "px";

                    ghost.style.top =
                        event.clientY + 12 + "px";
                }
            },

            true
        );

        document.addEventListener(
            "pointerup",

            event => {
                if (
                    !drag ||
                    drag.pointerID !== event.pointerId
                ) {
                    return;
                }

                event.preventDefault();
                event.stopImmediatePropagation();

                let source = drag.block;

                cancelDrag();

                let target =
                    blockFromElement(
                        document.elementFromPoint(
                            event.clientX,
                            event.clientY
                        )
                    );

                if (target?.isShadow?.()) {
                    target = parentOf(target);
                }

                if (
                    !liveBlock(target) ||
                    target === source ||
                    isAncestor(source, target)
                ) {
                    return;
                }

                chooseDestination(
                    source,
                    target,
                    event.clientX,
                    event.clientY
                );
            },

            true
        );

        document.addEventListener(
            "pointercancel",

            cancelDrag,

            true
        );

        document.addEventListener(
            "contextmenu",

            event => {
                if (!event.shiftKey) {
                    return;
                }

                let block =
                    blockFromElement(event.target);

                if (
                    !liveBlock(block) ||
                    block.isShadow?.()
                ) {
                    return;
                }

                event.preventDefault();
                event.stopImmediatePropagation();

                safe(() =>
                    openMenu(
                        block,
                        event.clientX,
                        event.clientY
                    )
                );
            },

            true
        );

        document.addEventListener(
            "pointerdown",

            event => {
                if (
                    menu &&
                    !menu.contains(event.target)
                ) {
                    closeMenu();
                }
            },

            true
        );

        document.addEventListener(
            "keydown",

            event => {
                if (event.key === "Escape") {
                    cancelDrag();
                    closeMenu();
                }
            },

            true
        );

        globalThis.addEventListener(
            "blur",
            cancelDrag
        );
    }

    // =====================================
    // Repair workspace
    // =====================================

    function repairWorkspace() {
        let ws = workspace();

        if (!ws) return false;

        if (ws.isDragging?.()) {
            return fail(
                "Finish dragging before repairing."
            );
        }

        cleanupAllManagers();

        let blocks =
            ws.getAllBlocks(false);

        for (let block of blocks) {
            if (
                !liveBlock(block) ||
                markerBlock(block)
            ) {
                continue;
            }

            for (
                let connection of
                connections(block)
            ) {
                if (
                    connection.targetConnection &&
                    !liveConnection(
                        connection.targetConnection
                    )
                ) {
                    safe(() =>
                        disconnect(connection)
                    );

                    statistics.repairs++;
                }

                if (mode === 2) {
                    safe(() =>
                        repairConnectionPosition(
                            connection
                        )
                    );
                }
            }

            relaxBlock(block);

            safe(() =>
                positionExtraPorts(block)
            );
        }

        for (let block of blocks.reverse()) {
            render(block);
        }

        resetCache();

        ws.resizeContents?.();

        return true;
    }

    // =====================================
    // Diagnostics
    // =====================================

    function blockInfo(block) {
        if (!liveBlock(block)) return {};

        return {
            id: block.id,

            opcode: block.type,

            shape: detectShape(block),

            actualShape: actualShape(block),

            originalShape:
                originalShapes.get(block)?.shape ??
                detectShape(block),

            extraPorts: [
                ...(
                    extraPorts.get(block)
                        ?.added.keys() ?? []
                )
            ],

            connections:
                connections(block).map(c => ({
                    type: c.type,

                    check: getCheck(c),

                    x: finite(c.x_),
                    y: finite(c.y_),

                    validPosition:
                        validConnectionPosition(c),

                    connectedTo:
                        sourceBlock(
                            c.targetConnection
                        )?.id ?? ""
                })),

            inputs:
                (block.inputList || []).map(input => ({
                    name: input.name,
                    type: input.type,

                    connectedTo:
                        input.connection
                            ?.targetBlock?.()
                            ?.id ?? ""
                }))
        };
    }

    function markerCount() {
        let ws = workspace();

        if (!ws) return 0;

        return ws.getAllBlocks(false)
            .filter(block =>
                markerBlock(block) &&
                connections(block).some(
                    c => c.targetConnection
                )
            ).length;
    }

    // =====================================
    // Initialization
    // =====================================

    function initialize() {
        if (initialization) {
            return initialization;
        }

        initialization = (async () => {
            try {
                await getBlockly();

                if (!initialized) {
                    installMarkerHooks();
                    installCoordinateHooks();
                    installConnectionHooks();
                    installRenderPatch();
                    installPointerHandlers();

                    initialized = true;
                }

                installWorkspaceHooks();
                scanAll();

                return true;

            } catch (error) {
                fail(error);

                return false;

            } finally {
                initialization = null;
            }
        })();

        return initialization;
    }

    vm.on?.("workspaceUpdate", () => {
        setTimeout(initialize, 0);
    });

    // =====================================
    // Block helpers
    // =====================================

    function S(value = "") {
        return {
            type: AT.STRING,
            defaultValue: value
        };
    }

    function M(menu) {
        return {
            type: AT.STRING,
            menu
        };
    }

    function command(opcode, text, args = {}) {
        return {
            opcode,
            blockType: BT.COMMAND,
            text,
            arguments: args
        };
    }

    function reporter(opcode, text, args = {}) {
        return {
            opcode,
            blockType: BT.REPORTER,
            text,
            arguments: args,
            disableMonitor: true
        };
    }

    function boolean(opcode, text, args = {}) {
        return {
            opcode,
            blockType: BT.BOOLEAN,
            text,
            arguments: args,
            disableMonitor: true
        };
    }

    function label(text) {
        return {
            blockType: BT.LABEL,
            text
        };
    }

    // =====================================
    // Extension
    // =====================================

    class LuckDuck {
        getInfo() {
            return {
                id: "LuckDuck",
                name: "LuckDuck",

                color1: "#D0AC28",
                color2: "#AE8D19",
                color3: "#80670D",

                blocks: [
                    label("Modes"),

                    command(
                        "setMode",
                        "set LuckDuck to [MODE]",
                        {
                            MODE: M("modes")
                        }
                    ),

                    reporter(
                        "getMode",
                        "current mode number"
                    ),

                    reporter(
                        "getModeName",
                        "current mode name"
                    ),

                    boolean(
                        "isMode",
                        "mode [MODE] is active",
                        {
                            MODE: M("modes")
                        }
                    ),

                    command(
                        "normalMode",
                        "return to Normal mode"
                    ),

                    command(
                        "typelessMode",
                        "remove type restrictions"
                    ),

                    command(
                        "chaosMode",
                        "remove shape restrictions"
                    ),

                    command(
                        "morphMode",
                        "switch to Morph mode"
                    ),

                    "---",

                    label("Absolute Chaos"),

                    command(
                        "attach",
                        "force connect block [CHILD] to input [INPUT] of [PARENT]",
                        {
                            CHILD: S("childID"),
                            PARENT: S("parentID"),
                            INPUT: S("@next")
                        }
                    ),

                    command(
                        "attachBelow",
                        "force connect block [CHILD] below [PARENT]",
                        {
                            CHILD: S("childID"),
                            PARENT: S("parentID")
                        }
                    ),

                    command(
                        "addPort",
                        "add [PORT] to block [ID]",
                        {
                            ID: S("blockID"),
                            PORT: M("ports")
                        }
                    ),

                    command(
                        "addAllPorts",
                        "add all connection ports to block [ID]",
                        {
                            ID: S("blockID")
                        }
                    ),

                    command(
                        "removePorts",
                        "remove extra ports from block [ID]",
                        {
                            ID: S("blockID")
                        }
                    ),

                    command(
                        "setPreserveAppearance",
                        "set preserve original appearance to [STATE]",
                        {
                            STATE: M("states")
                        }
                    ),

                    boolean(
                        "preservingAppearance",
                        "preserve original appearance"
                    ),

                    reporter(
                        "extraPortCount",
                        "number of blocks with extra ports"
                    ),

                    reporter(
                        "getExtraPorts",
                        "extra ports of block [ID]",
                        {
                            ID: S("blockID")
                        }
                    ),

                    "---",

                    label("Morph"),

                    command(
                        "transformSelected",
                        "convert selected block to [SHAPE]",
                        {
                            SHAPE: M("shapes")
                        }
                    ),

                    command(
                        "transformByID",
                        "convert block [ID] to [SHAPE]",
                        {
                            ID: S("blockID"),
                            SHAPE: M("shapes")
                        }
                    ),

                    command(
                        "restoreSelected",
                        "restore selected block"
                    ),

                    command(
                        "restoreByID",
                        "restore block [ID]",
                        {
                            ID: S("blockID")
                        }
                    ),

                    command(
                        "restoreAll",
                        "restore all block shapes"
                    ),

                    reporter(
                        "getShape",
                        "shape of block [ID]",
                        {
                            ID: S("blockID")
                        }
                    ),

                    reporter(
                        "getOriginalShape",
                        "original shape of block [ID]",
                        {
                            ID: S("blockID")
                        }
                    ),

                    boolean(
                        "isTransformed",
                        "block [ID] is transformed",
                        {
                            ID: S("blockID")
                        }
                    ),

                    reporter(
                        "transformedCount",
                        "number of transformed blocks"
                    ),

                    "---",

                    label("Connection Management"),

                    command(
                        "detach",
                        "detach block [ID] from parent",
                        {
                            ID: S("blockID")
                        }
                    ),

                    reporter(
                        "getInputs",
                        "inputs of block [ID] (JSON)",
                        {
                            ID: S("blockID")
                        }
                    ),

                    reporter(
                        "getConnections",
                        "connections of block [ID] (JSON)",
                        {
                            ID: S("blockID")
                        }
                    ),

                    "---",

                    label("Insertion Marker Repair"),

                    command(
                        "repairMarkers",
                        "repair leftover insertion markers"
                    ),

                    reporter(
                        "connectedMarkers",
                        "number of markers with remaining connections"
                    ),

                    reporter(
                        "markerRepairCount",
                        "marker repair count"
                    ),

                    reporter(
                        "coordinateRepairCount",
                        "NaN coordinate repair count"
                    ),

                    reporter(
                        "blockedPreviewCount",
                        "blocked insertion preview count"
                    ),

                    boolean(
                        "previewDisabled",
                        "insertion previews disabled"
                    ),

                    "---",

                    label("Editor"),

                    command(
                        "openMenu",
                        "open selected block menu"
                    ),

                    reporter(
                        "selectedID",
                        "selected block ID"
                    ),

                    reporter(
                        "selectedOpcode",
                        "selected block opcode"
                    ),

                    reporter(
                        "lastBlockID",
                        "last modified block ID"
                    ),

                    reporter(
                        "allBlockIDs",
                        "all block IDs in current workspace"
                    ),

                    reporter(
                        "blockInfo",
                        "block [ID] information (JSON)",
                        {
                            ID: S("blockID")
                        }
                    ),

                    command(
                        "refresh",
                        "refresh block editor"
                    ),

                    "---",

                    label("Repair"),

                    command(
                        "repair",
                        "repair connections and rendering"
                    ),

                    command(
                        "setAutoRepair",
                        "set auto repair to [STATE]",
                        {
                            STATE: M("states")
                        }
                    ),

                    boolean(
                        "autoRepairEnabled",
                        "auto repair enabled"
                    ),

                    boolean(
                        "editorAvailable",
                        "connected to block editor"
                    ),

                    reporter(
                        "getStatistics",
                        "LuckDuck statistics"
                    ),

                    reporter(
                        "getHistory",
                        "LuckDuck action history"
                    ),

                    command(
                        "clearHistory",
                        "clear action history"
                    ),

                    reporter(
                        "getError",
                        "LuckDuck last error"
                    ),

                    command(
                        "clearError",
                        "clear error"
                    ),

                    reporter(
                        "version",
                        "LuckDuck version"
                    )
                ],

                menus: {
                    modes: {
                        acceptReporters: true,

                        items: modeNames.map(
                            (name, index) => ({
                                text:
                                    index + " — " + name,

                                value:
                                    String(index)
                            })
                        )
                    },

                    shapes: {
                        acceptReporters: true,

                        items: shapes.map(shape => ({
                            text: shapeLabels[shape],
                            value: shape
                        }))
                    },

                    ports: {
                        acceptReporters: true,

                        items: [
                            {
                                text: "Value output",
                                value: "outputConnection"
                            },
                            {
                                text: "Previous connection",
                                value: "previousConnection"
                            },
                            {
                                text: "Next connection",
                                value: "nextConnection"
                            }
                        ]
                    },

                    states: {
                        acceptReporters: true,
                        items: ["ON", "OFF"]
                    }
                }
            };
        }

        // =================================
        // Modes
        // =================================

        async setMode(args) {
            if (await initialize()) {
                safe(() =>
                    setMode(args.MODE)
                );
            }
        }

        getMode() {
            return mode;
        }

        getModeName() {
            return modeNames[mode];
        }

        isMode(args) {
            return mode === Number(args.MODE);
        }

        async normalMode() {
            if (await initialize()) {
                safe(() => setMode(0));
            }
        }

        async typelessMode() {
            if (await initialize()) {
                safe(() => setMode(1));
            }
        }

        async chaosMode() {
            if (await initialize()) {
                safe(() => setMode(2));
            }
        }

        async morphMode() {
            if (await initialize()) {
                safe(() => setMode(3));
            }
        }

        // =================================
        // Absolute Chaos
        // =================================

        attach(args) {
            safe(() =>
                forceAttach(
                    findBlock(args.PARENT),
                    args.INPUT,
                    findBlock(args.CHILD)
                )
            );
        }

        attachBelow(args) {
            safe(() =>
                forceAttach(
                    findBlock(args.PARENT),
                    "@next",
                    findBlock(args.CHILD)
                )
            );
        }

        addPort(args) {
            safe(() => {
                let block =
                    findBlock(args.ID);

                createPort(
                    block,
                    str(args.PORT)
                );

                renderParents(block);
            });
        }

        addAllPorts(args) {
            safe(() => {
                let block =
                    findBlock(args.ID);

                for (let property of [
                    "outputConnection",
                    "previousConnection",
                    "nextConnection"
                ]) {
                    createPort(block, property);
                }

                renderParents(block);
            });
        }

        removePorts(args) {
            safe(() =>
                removeExtraPorts(
                    findBlock(args.ID)
                )
            );
        }

        setPreserveAppearance(args) {
            preserveAppearance =
                args.STATE === "ON";

            for (let block of portBlocks) {
                renderParents(block);
            }
        }

        preservingAppearance() {
            return preserveAppearance;
        }

        extraPortCount() {
            return [...portBlocks]
                .filter(liveBlock).length;
        }

        getExtraPorts(args) {
            return json([
                ...(
                    extraPorts.get(
                        findBlock(args.ID)
                    )?.added.keys() ?? []
                )
            ]);
        }

        // =================================
        // Morph
        // =================================

        transformSelected(args) {
            safe(() =>
                morph(
                    selectedBlock(),
                    str(args.SHAPE)
                )
            );
        }

        transformByID(args) {
            safe(() =>
                morph(
                    findBlock(args.ID),
                    str(args.SHAPE)
                )
            );
        }

        restoreSelected() {
            safe(() =>
                restoreShape(selectedBlock())
            );
        }

        restoreByID(args) {
            safe(() =>
                restoreShape(
                    findBlock(args.ID)
                )
            );
        }

        restoreAll() {
            restoreAll();
        }

        getShape(args) {
            return detectShape(
                findBlock(args.ID)
            );
        }

        getOriginalShape(args) {
            let block =
                findBlock(args.ID);

            return (
                originalShapes.get(block)?.shape ??
                detectShape(block)
            );
        }

        isTransformed(args) {
            return originalShapes.has(
                findBlock(args.ID)
            );
        }

        transformedCount() {
            return [...modifiedBlocks]
                .filter(liveBlock).length;
        }

        // =================================
        // Connections
        // =================================

        detach(args) {
            safe(() => {
                let block = findBlock(args.ID);

                checkBlock(block);

                let parent = parentOf(block);

                disconnectParent(block);

                renderParents(block);

                if (parent) {
                    renderParents(parent);
                }

                resetCache();
            });
        }

        getInputs(args) {
            return json(
                blockInfo(
                    findBlock(args.ID)
                ).inputs ?? []
            );
        }

        getConnections(args) {
            return json(
                blockInfo(
                    findBlock(args.ID)
                ).connections ?? []
            );
        }

        // =================================
        // Marker diagnostics
        // =================================

        repairMarkers() {
            if (
                workspace()?.isDragging?.()
            ) {
                return fail(
                    "Finish dragging first."
                );
            }

            cleanupAllManagers();
        }

        connectedMarkers() {
            return markerCount();
        }

        markerRepairCount() {
            return statistics.markerRepairs;
        }

        coordinateRepairCount() {
            return statistics.coordinateRepairs;
        }

        blockedPreviewCount() {
            return statistics.blockedPreviews;
        }

        previewDisabled() {
            return mode === 2 && initialized;
        }

        // =================================
        // Editor
        // =================================

        openMenu() {
            safe(() => {
                let block = selectedBlock();

                checkBlock(block);

                let rect =
                    block.getSvgRoot()
                        .getBoundingClientRect();

                openMenu(
                    block,
                    rect.right,
                    rect.top
                );
            });
        }

        selectedID() {
            return selectedBlock()?.id ?? "";
        }

        selectedOpcode() {
            return selectedBlock()?.type ?? "";
        }

        lastBlockID() {
            return lastBlockID;
        }

        allBlockIDs() {
            return json(
                workspace()
                    ?.getAllBlocks(false)
                    .filter(block =>
                        !markerBlock(block)
                    )
                    .map(block => block.id) ??
                []
            );
        }

        blockInfo(args) {
            return json(
                blockInfo(
                    findBlock(args.ID)
                )
            );
        }

        async refresh() {
            await initialize();
            safe(scanAll);
        }

        // =================================
        // Repair
        // =================================

        async repair() {
            await initialize();
            safe(repairWorkspace);
        }

        setAutoRepair(args) {
            autoRepair =
                args.STATE === "ON";
        }

        autoRepairEnabled() {
            return autoRepair;
        }

        editorAvailable() {
            return !!workspace();
        }

        getStatistics() {
            return json({
                version: "1.2",

                ...statistics,

                mode,
                modeName: modeNames[mode],

                preserveAppearance,
                autoRepair,

                previewDisabled:
                    mode === 2,

                connectedMarkers:
                    markerCount(),

                extraPortBlocks:
                    [...portBlocks]
                        .filter(liveBlock).length,

                transformedBlocks:
                    [...modifiedBlocks]
                        .filter(liveBlock).length,

                editorAvailable:
                    !!workspace(),

                lastBlockID,
                lastError
            });
        }

        getHistory() {
            return json(history);
        }

        clearHistory() {
            history.length = 0;
        }

        getError() {
            return lastError;
        }

        clearError() {
            lastError = "";
        }

        version() {
            return "1.2";
        }
    }

    Scratch.extensions.register(
        new LuckDuck()
    );

    initialize();

    for (let delay of [
        250,
        1000,
        3000
    ]) {
        setTimeout(
            initialize,
            delay
        );
    }

})(Scratch);
