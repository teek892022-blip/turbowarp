
(function (Scratch) {
    'use strict';

    if (!Scratch.extensions.unsandboxed) {
        throw new Error('HighWarp requires unsandboxed mode');
    }

    const vm = Scratch.vm;
    const runtime = vm.runtime;
    const B = Scratch.BlockType;
    const A = Scratch.ArgumentType;

    const PREFIX = 'HighWarp2:';
    const HAT = 'highwarp_define';

    const contexts = new WeakMap();
    const pending = new Map();

    const str = (value = '') => ({
        type: A.STRING,
        defaultValue: value
    });

    const num = (value = 1) => ({
        type: A.NUMBER,
        defaultValue: value
    });

    const pack = value =>
        PREFIX + JSON.stringify(value);

    const unpack = value => {
        if (
            typeof value === 'string' &&
            value.startsWith(PREFIX)
        ) {
            return JSON.parse(
                value.slice(PREFIX.length)
            );
        }

        return {
            type: 'named',
            name: String(value),
            bound: [],
            captures: []
        };
    };

    const output = value => {
        if (
            typeof value === 'number' ||
            typeof value === 'string' ||
            typeof value === 'boolean'
        ) {
            return value;
        }

        return JSON.stringify(value) ?? '';
    };

    const array = value => {
        const result = JSON.parse(String(value));

        if (!Array.isArray(result)) {
            throw new Error('A JSON array is required');
        }

        return result;
    };

    class HighWarp {
        constructor() {
            this.error = '';

            runtime.on('AFTER_EXECUTE', () => {
                for (const [thread, state] of pending) {
                    if (
                        thread.status === 4 ||
                        !runtime.threads.includes(thread)
                    ) {
                        pending.delete(thread);
                        state.resolve('');
                    }
                }
            });

            runtime.on('PROJECT_STOP_ALL', () => {
                for (const [thread, state] of pending) {
                    pending.delete(thread);
                    state.resolve('');
                }
            });
        }

        getInfo() {
            return {
                id: 'highwarp',
                name: 'HighWarp 2.0',
                color1: '#8054C7',
                color2: '#6941AA',
                color3: '#593696',

                blocks: [
                    {
                        opcode: 'define',
                        blockType: B.HAT,
                        text: 'when function [NAME] is called',
                        isEdgeActivated: false,
                        shouldRestartExistingThreads: false,
                        arguments: {
                            NAME: str('square')
                        }
                    },
                    {
                        opcode: 'argument',
                        blockType: B.REPORTER,
                        text: 'argument [N]',
                        disableMonitor: true,
                        arguments: {
                            N: num(1)
                        }
                    },
                    {
                        opcode: 'arguments',
                        blockType: B.REPORTER,
                        text: 'all arguments (JSON)',
                        disableMonitor: true
                    },
                    {
                        opcode: 'argumentCount',
                        blockType: B.REPORTER,
                        text: 'argument count',
                        disableMonitor: true
                    },
                    {
                        opcode: 'returnValue',
                        blockType: B.COMMAND,
                        text: 'return [V]',
                        isTerminal: true,
                        arguments: {
                            V: str(0)
                        }
                    },
                    {
                        opcode: 'returnVoid',
                        blockType: B.COMMAND,
                        text: 'return',
                        isTerminal: true
                    },

                    '---',

                    {
                        opcode: 'reference',
                        blockType: B.REPORTER,
                        text: 'reference to function [NAME]',
                        arguments: {
                            NAME: str('square')
                        }
                    },
                    {
                        opcode: 'call0',
                        blockType: B.REPORTER,
                        text: 'call function [F]',
                        arguments: {
                            F: str('square')
                        }
                    },
                    {
                        opcode: 'call',
                        blockType: B.REPORTER,
                        text: 'call function [F] with [X]',
                        arguments: {
                            F: str('square'),
                            X: str(5)
                        }
                    },
                    {
                        opcode: 'call2',
                        blockType: B.REPORTER,
                        text: 'call function [F] with [X], [Y]',
                        arguments: {
                            F: str('apply'),
                            X: str('square'),
                            Y: str(5)
                        }
                    },
                    {
                        opcode: 'call3',
                        blockType: B.REPORTER,
                        text: 'call function [F] with [X], [Y], [Z]',
                        arguments: {
                            F: str('f'),
                            X: str(1),
                            Y: str(2),
                            Z: str(3)
                        }
                    },
                    {
                        opcode: 'callN',
                        blockType: B.REPORTER,
                        text: 'call function [F] with arguments JSON [ARGS]',
                        arguments: {
                            F: str('f'),
                            ARGS: str('[1,2,3]')
                        }
                    },
                    {
                        opcode: 'execute',
                        blockType: B.COMMAND,
                        text: 'execute function [F] with arguments JSON [ARGS]',
                        arguments: {
                            F: str('f'),
                            ARGS: str('[]')
                        }
                    },
                    {
                        opcode: 'self',
                        blockType: B.REPORTER,
                        text: 'current function',
                        disableMonitor: true
                    },
                    {
                        opcode: 'isFunction',
                        blockType: B.BOOLEAN,
                        text: '[F] is a function?',
                        arguments: {
                            F: str('square')
                        }
                    },

                    '---',

                    {
                        opcode: 'bind',
                        blockType: B.REPORTER,
                        text: 'bind [X] as first unbound argument of [F]',
                        arguments: {
                            F: str('add'),
                            X: str(10)
                        }
                    },
                    {
                        opcode: 'compose',
                        blockType: B.REPORTER,
                        text: 'compose functions [F] ∘ [G]',
                        arguments: {
                            F: str('f'),
                            G: str('g')
                        }
                    },
                    {
                        opcode: 'capture',
                        blockType: B.REPORTER,
                        text: 'capture [V] in function [F]',
                        arguments: {
                            F: str('adder'),
                            V: str(10)
                        }
                    },
                    {
                        opcode: 'captured',
                        blockType: B.REPORTER,
                        text: 'captured value [N]',
                        disableMonitor: true,
                        arguments: {
                            N: num(1)
                        }
                    },
                    {
                        opcode: 'captureCount',
                        blockType: B.REPORTER,
                        text: 'captured value count',
                        disableMonitor: true
                    },

                    '---',

                    {
                        opcode: 'map',
                        blockType: B.REPORTER,
                        text: 'map [F] over [L]',
                        arguments: {
                            F: str('square'),
                            L: str('[1,2,3,4]')
                        }
                    },
                    {
                        opcode: 'filter',
                        blockType: B.REPORTER,
                        text: 'filter [F] over [L]',
                        arguments: {
                            F: str('even'),
                            L: str('[1,2,3,4]')
                        }
                    },
                    {
                        opcode: 'reduce',
                        blockType: B.REPORTER,
                        text: 'reduce [F] over [L] initial value [I]',
                        arguments: {
                            F: str('add'),
                            L: str('[1,2,3,4]'),
                            I: str(0)
                        }
                    },
                    {
                        opcode: 'forEach',
                        blockType: B.COMMAND,
                        text: 'forEach [F] over [L]',
                        arguments: {
                            F: str('f'),
                            L: str('[1,2,3,4]')
                        }
                    },

                    '---',

                    {
                        opcode: 'listFunctions',
                        blockType: B.REPORTER,
                        text: 'defined functions (JSON)',
                        disableMonitor: true
                    },
                    {
                        opcode: 'activeCount',
                        blockType: B.REPORTER,
                        text: 'active function count'
                    },
                    {
                        opcode: 'lastError',
                        blockType: B.REPORTER,
                        text: 'last error'
                    }
                ]
            };
        }

        // -------------------------
        // Find function definitions
        // -------------------------

        getDefinitions() {
            const definitions = [];

            for (const target of runtime.targets) {
                if (
                    !target.isStage &&
                    target.isOriginal === false
                ) {
                    continue;
                }

                const blocks = target.blocks;

                for (const id of blocks.getScripts()) {
                    const block = blocks.getBlock(id);

                    if (!block || block.opcode !== HAT) {
                        continue;
                    }

                    let name = '';

                    const field =
                        block.fields &&
                        block.fields.NAME;

                    if (field) {
                        name = String(field.value);
                    } else {
                        const input =
                            block.inputs &&
                            block.inputs.NAME;

                        if (!input) continue;

                        const nameBlock = blocks.getBlock(
                            input.shadow || input.block
                        );

                        if (!nameBlock) continue;

                        const fields =
                            nameBlock.fields || {};

                        const field =
                            fields.TEXT ||
                            fields.NUM ||
                            Object.values(fields)[0];

                        if (!field) continue;

                        name = String(field.value);
                    }

                    definitions.push({
                        name,
                        target,
                        id
                    });
                }
            }

            return definitions;
        }

        findDefinition(name, target) {
            const defs = this.getDefinitions()
                .filter(x => x.name === name);

            return (
                defs.find(x => x.target === target) ||
                defs[0] ||
                null
            );
        }

        resolveDefinition(fn, target) {
            if (fn.id && fn.targetId) {
                const found = this.getDefinitions()
                    .find(x =>
                        x.id === fn.id &&
                        x.target.id === fn.targetId
                    );

                if (found) return found;
            }

            return this.findDefinition(
                fn.name,
                target
            );
        }

        // -------------------------
        // Function values
        // -------------------------

        reference({NAME}, util) {
            const name = String(NAME);
            const def = this.findDefinition(
                name,
                util.target
            );

            return pack({
                type: 'named',
                name,
                id: def ? def.id : '',
                targetId: def ? def.target.id : '',
                bound: [],
                captures: []
            });
        }

        define(args, util) {
            return contexts.has(util.thread);
        }

        self(args, util) {
            const ctx = contexts.get(util.thread);
            return ctx ? pack(ctx.fn) : '';
        }

        argument({N}, util) {
            const ctx = contexts.get(util.thread);

            if (!ctx) return '';

            const i = Math.floor(Number(N)) - 1;

            return output(ctx.args[i]);
        }

        arguments(args, util) {
            const ctx = contexts.get(util.thread);

            return JSON.stringify(
                ctx ? ctx.args : []
            );
        }

        argumentCount(args, util) {
            const ctx = contexts.get(util.thread);

            return ctx ? ctx.args.length : 0;
        }

        captured({N}, util) {
            const ctx = contexts.get(util.thread);

            if (!ctx) return '';

            const i = Math.floor(Number(N)) - 1;

            return output(
                (ctx.fn.captures || [])[i]
            );
        }

        captureCount(args, util) {
            const ctx = contexts.get(util.thread);

            return ctx
                ? (ctx.fn.captures || []).length
                : 0;
        }

        // -------------------------
        // return
        // -------------------------

        finish(thread, value) {
            const state = pending.get(thread);

            if (!state) return;

            pending.delete(thread);
            state.resolve(output(value));
        }

        returnValue({V}, util) {
            this.finish(util.thread, V);

            util.stopThisScript();
        }

        returnVoid(args, util) {
            this.finish(util.thread, '');

            util.stopThisScript();
        }

        // -------------------------
        // Function execution engine
        // -------------------------

        async invoke(value, args, target, depth = 0) {
            if (depth > 256) {
                throw new Error('Function call depth limit exceeded');
            }

            const fn = unpack(value);

            args = [
                ...(fn.bound || []),
                ...args
            ];

            if (fn.type === 'compose') {
                const result = await this.invoke(
                    fn.g,
                    args,
                    target,
                    depth + 1
                );

                return this.invoke(
                    fn.f,
                    [result],
                    target,
                    depth + 1
                );
            }

            if (fn.type !== 'named') {
                throw new Error('Unknown function format');
            }

            if (pending.size >= 1024) {
                throw new Error('Function thread limit exceeded');
            }

            const def = this.resolveDefinition(
                fn,
                target
            );

            if (!def) {
                throw new Error(
                    'Undefined function: ' + fn.name
                );
            }

            const thread = runtime._pushThread(
                def.id,
                def.target,
                {
                    stackClick: false
                }
            );

            if (!thread) {
                throw new Error(
                    'Failed to start function'
                );
            }

            contexts.set(thread, {
                fn,
                args,
                depth
            });

            return new Promise(resolve => {
                pending.set(thread, {
                    resolve
                });
            });
        }

        async safe(fn) {
            try {
                this.error = '';

                return output(await fn());
            } catch (e) {
                this.error = String(
                    e.message || e
                );

                return '';
            }
        }

        invokeFrom(value, args, util) {
            const ctx = contexts.get(util.thread);

            const depth = ctx
                ? ctx.depth + 1
                : 0;

            return this.invoke(
                value,
                args,
                util.target,
                depth
            );
        }

        call0({F}, util) {
            return this.safe(() =>
                this.invokeFrom(F, [], util)
            );
        }

        call({F, X}, util) {
            return this.safe(() =>
                this.invokeFrom(F, [X], util)
            );
        }

        call2({F, X, Y}, util) {
            return this.safe(() =>
                this.invokeFrom(F, [X, Y], util)
            );
        }

        call3({F, X, Y, Z}, util) {
            return this.safe(() =>
                this.invokeFrom(F, [X, Y, Z], util)
            );
        }

        callN({F, ARGS}, util) {
            return this.safe(() =>
                this.invokeFrom(
                    F,
                    array(ARGS),
                    util
                )
            );
        }

        execute({F, ARGS}, util) {
            return this.callN({F, ARGS}, util);
        }

        // -------------------------
        // Higher-order functions and closures
        // -------------------------

        bind({F, X}) {
            try {
                const fn = unpack(F);

                fn.bound = [
                    ...(fn.bound || []),
                    X
                ];

                return pack(fn);
            } catch (e) {
                this.error = String(e);
                return '';
            }
        }

        compose({F, G}) {
            return pack({
                type: 'compose',
                f: F,
                g: G,
                bound: [],
                captures: []
            });
        }

        capture({F, V}) {
            try {
                const fn = unpack(F);

                fn.captures = [
                    ...(fn.captures || []),
                    V
                ];

                return pack(fn);
            } catch (e) {
                this.error = String(e);
                return '';
            }
        }

        isFunction({F}, util) {
            try {
                const fn = unpack(F);

                if (fn.type === 'compose') {
                    return (
                        this.isFunction(
                            {F: fn.f}, util
                        ) &&
                        this.isFunction(
                            {F: fn.g}, util
                        )
                    );
                }

                return Boolean(
                    this.resolveDefinition(
                        fn,
                        util.target
                    )
                );
            } catch {
                return false;
            }
        }

        // -------------------------
        // map / filter / reduce
        // -------------------------

        map({F, L}, util) {
            const target = util.target;
            const ctx = contexts.get(util.thread);
            const depth = ctx ? ctx.depth + 1 : 0;

            return this.safe(async () => {
                const source = array(L);
                const result = [];

                for (const x of source) {
                    result.push(
                        await this.invoke(
                            F, [x], target, depth
                        )
                    );
                }

                return JSON.stringify(result);
            });
        }

        filter({F, L}, util) {
            const target = util.target;
            const ctx = contexts.get(util.thread);
            const depth = ctx ? ctx.depth + 1 : 0;

            return this.safe(async () => {
                const source = array(L);
                const result = [];

                for (const x of source) {
                    const condition =
                        await this.invoke(
                            F, [x], target, depth
                        );

                    if (Scratch.Cast.toBoolean(condition)) {
                        result.push(x);
                    }
                }

                return JSON.stringify(result);
            });
        }

        reduce({F, L, I}, util) {
            const target = util.target;
            const ctx = contexts.get(util.thread);
            const depth = ctx ? ctx.depth + 1 : 0;

            return this.safe(async () => {
                const source = array(L);
                let acc = I;

                for (const x of source) {
                    acc = await this.invoke(
                        F,
                        [acc, x],
                        target,
                        depth
                    );
                }

                return acc;
            });
        }

        forEach({F, L}, util) {
            const target = util.target;
            const ctx = contexts.get(util.thread);
            const depth = ctx ? ctx.depth + 1 : 0;

            return this.safe(async () => {
                for (const x of array(L)) {
                    await this.invoke(
                        F, [x], target, depth
                    );
                }

                return '';
            });
        }

        // -------------------------
        // Debugging
        // -------------------------

        listFunctions() {
            return JSON.stringify(
                this.getDefinitions()
                    .map(x => x.name)
            );
        }

        activeCount() {
            return pending.size;
        }

        lastError() {
            return this.error;
        }
    }

    Scratch.extensions.register(new HighWarp());

})(Scratch);
