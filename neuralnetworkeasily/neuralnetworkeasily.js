
(function (Scratch) {
    'use strict';

    const B = Scratch.BlockType;
    const A = Scratch.ArgumentType;

    const networks = new Map();

    const MAX_PARAMS = 2000000;
    const MAX_LAYERS = 64;
    const MAX_WIDTH = 4096;

    const str = value => ({
        type: A.STRING,
        defaultValue: value
    });

    const num = value => ({
        type: A.NUMBER,
        defaultValue: value
    });

    const activations = {
        linear: x => x,
        sigmoid: x => 1 / (1 + Math.exp(-x)),
        tanh: x => Math.tanh(x),
        relu: x => Math.max(0, x),
        leakyrelu: x => x > 0 ? x : x * 0.01,
        swish: x => x / (1 + Math.exp(-x)),
        softplus: x => Math.max(0, x) +
            Math.log1p(Math.exp(-Math.abs(x)))
    };

    const derivatives = {
        linear: (x, y) => 1,
        sigmoid: (x, y) => y * (1 - y),
        tanh: (x, y) => 1 - y * y,
        relu: (x, y) => x > 0 ? 1 : 0,
        leakyrelu: (x, y) => x > 0 ? 1 : 0.01,
        swish: (x, y) => {
            const s = activations.sigmoid(x);
            return s + x * s * (1 - s);
        },
        softplus: x => activations.sigmoid(x)
    };

    const datasets = {
        XOR: [
            [[0, 0], [0]],
            [[0, 1], [1]],
            [[1, 0], [1]],
            [[1, 1], [0]]
        ],
        AND: [
            [[0, 0], [0]],
            [[0, 1], [0]],
            [[1, 0], [0]],
            [[1, 1], [1]]
        ],
        OR: [
            [[0, 0], [0]],
            [[0, 1], [1]],
            [[1, 0], [1]],
            [[1, 1], [1]]
        ],
        NAND: [
            [[0, 0], [1]],
            [[0, 1], [1]],
            [[1, 0], [1]],
            [[1, 1], [0]]
        ],
        XNOR: [
            [[0, 0], [1]],
            [[0, 1], [0]],
            [[1, 0], [0]],
            [[1, 1], [1]]
        ],
        NOT: [
            [[0], [1]],
            [[1], [0]]
        ]
    };

    const parse = value =>
        JSON.parse(String(value));

    const vector = (value, size) => {
        if (!Array.isArray(value)) {
            throw Error('配列が必要です');
        }

        if (value.length !== size) {
            throw Error(
                '要素数が違います。必要: ' + size
            );
        }

        return value.map(x => {
            const n = Number(x);

            if (!Number.isFinite(n)) {
                throw Error('無効な数値');
            }

            return n;
        });
    };

    const gaussian = () => {
        const u = 1 - Math.random();
        const v = Math.random();

        return Math.sqrt(-2 * Math.log(u)) *
            Math.cos(2 * Math.PI * v);
    };

    const parameterCount = sizes => {
        let total = 0;

        for (let i = 1; i < sizes.length; i++) {
            total += sizes[i] * (sizes[i - 1] + 1);
        }

        return total;
    };

    function validateSizes(sizes) {
        if (
            !Array.isArray(sizes) ||
            sizes.length < 2 ||
            sizes.length > MAX_LAYERS
        ) {
            throw Error('層数は2～64');
        }

        for (const n of sizes) {
            if (
                !Number.isInteger(n) ||
                n < 1 ||
                n > MAX_WIDTH
            ) {
                throw Error(
                    '各層のニューロン数は1～4096'
                );
            }
        }

        if (parameterCount(sizes) > MAX_PARAMS) {
            throw Error('パラメーター数上限');
        }
    }

    class NeuralNetwork {
        constructor(sizes) {
            validateSizes(sizes);

            this.sizes = sizes.slice();
            this.layers = [];

            this.loss = 0;
            this.steps = 0;
            this.history = [];
            this.last = [];

            this.optimizer = 'adam';

            for (let l = 1; l < sizes.length; l++) {
                const input = sizes[l - 1];
                const output = sizes[l];

                const scale = Math.sqrt(
                    2 / (input + output)
                );

                const weights = Array.from(
                    {length: output},
                    () => Array.from(
                        {length: input},
                        () => gaussian() * scale
                    )
                );

                const biases = Array(output).fill(0);

                this.layers.push({
                    weights,
                    biases,
                    activation: l === sizes.length - 1
                        ? 'sigmoid'
                        : 'tanh'
                });
            }

            this.resetOptimizer();
        }

        resetOptimizer() {
            this.optStep = 0;

            this.m = this.layers.map(layer => ({
                w: layer.weights.map(row =>
                    row.map(() => 0)
                ),
                b: layer.biases.map(() => 0)
            }));

            this.v = this.layers.map(layer => ({
                w: layer.weights.map(row =>
                    row.map(() => 0)
                ),
                b: layer.biases.map(() => 0)
            }));
        }

        randomize() {
            for (let l = 0; l < this.layers.length; l++) {
                const layer = this.layers[l];

                const input = this.sizes[l];
                const output = this.sizes[l + 1];

                const scale =
                    layer.activation === 'relu' ||
                    layer.activation === 'leakyrelu'
                        ? Math.sqrt(2 / input)
                        : Math.sqrt(
                            2 / (input + output)
                        );

                for (let j = 0; j < output; j++) {
                    layer.biases[j] = 0;

                    for (let i = 0; i < input; i++) {
                        layer.weights[j][i] =
                            gaussian() * scale;
                    }
                }
            }

            this.steps = 0;
            this.loss = 0;
            this.history = [];
            this.last = [];
            this.resetOptimizer();
        }

        forward(input) {
            input = vector(input, this.sizes[0]);

            const activ = [input];
            const z = [];

            for (const layer of this.layers) {
                const previous =
                    activ[activ.length - 1];

                const values = [];
                const outputs = [];

                for (
                    let j = 0;
                    j < layer.biases.length;
                    j++
                ) {
                    let sum = layer.biases[j];

                    for (
                        let i = 0;
                        i < previous.length;
                        i++
                    ) {
                        sum +=
                            previous[i] *
                            layer.weights[j][i];
                    }

                    if (!Number.isFinite(sum)) {
                        throw Error(
                            '数値が発散しました'
                        );
                    }

                    values.push(sum);

                    outputs.push(
                        activations[
                            layer.activation
                        ](sum)
                    );
                }

                z.push(values);
                activ.push(outputs);
            }

            this.last = activ;

            return {
                activ,
                z,
                output: activ[activ.length - 1]
            };
        }

        predict(input) {
            return this.forward(input).output;
        }

        mse(prediction, expected) {
            let loss = 0;

            for (
                let i = 0;
                i < prediction.length;
                i++
            ) {
                const d =
                    prediction[i] - expected[i];

                loss += d * d;
            }

            return loss / prediction.length;
        }

        lossOn(data) {
            let loss = 0;

            for (const [input, expected] of data) {
                loss += this.mse(
                    this.predict(input),
                    expected
                );
            }

            return loss / data.length;
        }

        validateData(data) {
            if (
                !Array.isArray(data) ||
                data.length === 0 ||
                data.length > 100000
            ) {
                throw Error(
                    'データセットが無効です'
                );
            }

            return data.map(pair => {
                if (
                    !Array.isArray(pair) ||
                    pair.length !== 2
                ) {
                    throw Error(
                        'データ形式は[[入力],[正解]]'
                    );
                }

                return [
                    vector(pair[0], this.sizes[0]),
                    vector(
                        pair[1],
                        this.sizes[
                            this.sizes.length - 1
                        ]
                    )
                ];
            });
        }

        trainOne(input, expected, lr) {
            const lastLayer =
                this.layers.length - 1;

            expected = vector(
                expected,
                this.sizes[this.sizes.length - 1]
            );

            lr = Number(lr);

            if (!Number.isFinite(lr) || lr <= 0) {
                throw Error('学習率が無効');
            }

            const {activ, z, output} =
                this.forward(input);

            const loss = this.mse(
                output,
                expected
            );

            const deltas = new Array(
                this.layers.length
            );

            // 出力層の誤差勾配

            deltas[lastLayer] = output.map(
                (value, j) =>
                    2 * (value - expected[j]) /
                    output.length *
                    derivatives[
                        this.layers[lastLayer].activation
                    ](
                        z[lastLayer][j],
                        value
                    )
            );

            // 隠れ層への誤差逆伝播

            for (let l = lastLayer - 1; l >= 0; l--) {
                const layer = this.layers[l];
                const next = this.layers[l + 1];

                deltas[l] = [];

                for (
                    let j = 0;
                    j < layer.biases.length;
                    j++
                ) {
                    let sum = 0;

                    for (
                        let k = 0;
                        k < deltas[l + 1].length;
                        k++
                    ) {
                        sum +=
                            next.weights[k][j] *
                            deltas[l + 1][k];
                    }

                    deltas[l][j] =
                        sum *
                        derivatives[layer.activation](
                            z[l][j],
                            activ[l + 1][j]
                        );
                }
            }

            // 更新前に勾配を検証

            for (let l = 0; l < deltas.length; l++) {
                for (const d of deltas[l]) {
                    if (!Number.isFinite(d)) {
                        throw Error('勾配が発散');
                    }
                }
            }

            this.optStep++;

            const beta1 = 0.9;
            const beta2 = 0.999;
            const epsilon = 1e-8;

            const correction1 =
                1 - Math.pow(beta1, this.optStep);

            const correction2 =
                1 - Math.pow(beta2, this.optStep);

            // SGD / Adam

            const update = (param, g, m, v, i) => {
                if (!Number.isFinite(g)) {
                    throw Error('無効な勾配');
                }

                // Gradient clipping
                g = Math.max(-10, Math.min(10, g));

                let value;

                if (this.optimizer === 'sgd') {
                    value = param - lr * g;
                } else {
                    m[i] =
                        beta1 * m[i] +
                        (1 - beta1) * g;

                    v[i] =
                        beta2 * v[i] +
                        (1 - beta2) * g * g;

                    const mh = m[i] / correction1;
                    const vh = v[i] / correction2;

                    value = param -
                        lr * mh /
                        (Math.sqrt(vh) + epsilon);
                }

                if (!Number.isFinite(value)) {
                    throw Error('パラメーターが発散');
                }

                return value;
            };

            for (
                let l = 0;
                l < this.layers.length;
                l++
            ) {
                const layer = this.layers[l];

                for (
                    let j = 0;
                    j < layer.biases.length;
                    j++
                ) {
                    const d = deltas[l][j];

                    for (
                        let i = 0;
                        i < layer.weights[j].length;
                        i++
                    ) {
                        const g = d * activ[l][i];

                        layer.weights[j][i] = update(
                            layer.weights[j][i],
                            g,
                            this.m[l].w[j],
                            this.v[l].w[j],
                            i
                        );
                    }

                    layer.biases[j] = update(
                        layer.biases[j],
                        d,
                        this.m[l].b,
                        this.v[l].b,
                        j
                    );
                }
            }

            this.steps++;
            this.loss = loss;

            return loss;
        }

        recordLoss(loss) {
            this.loss = loss;
            this.history.push(loss);

            if (this.history.length > 10000) {
                this.history.shift();
            }
        }

        export() {
            return JSON.stringify({
                format: 'NeuralNetworkEasily-1',
                sizes: this.sizes,
                layers: this.layers,
                optimizer: this.optimizer,
                steps: this.steps,
                loss: this.loss,
                history: this.history,
                optStep: this.optStep,
                m: this.m,
                v: this.v
            });
        }
    }

    class NeuralNetworkEasily {
        constructor() {
            this.error = '';
            this.running = new Set();
            this.cancelled = new Set();

            if (Scratch.vm) {
                Scratch.vm.runtime.on(
                    'PROJECT_STOP_ALL',
                    () => {
                        for (const name of this.running) {
                            this.cancelled.add(name);
                        }
                    }
                );
            }
        }

        getInfo() {
            return {
                id: 'neuralnetworkeasily',
                name: 'NeuralNetworkEasily',
                color1: '#3178BF',
                color2: '#2666A7',
                color3: '#20568A',

                blocks: [
                    {
                        opcode: 'create',
                        blockType: B.COMMAND,
                        text: 'NN [N] を構造 [S] で作成',
                        arguments: {
                            N: str('brain'),
                            S: str('[2,8,1]')
                        }
                    },
                    {
                        opcode: 'deleteNetwork',
                        blockType: B.COMMAND,
                        text: 'NN [N] を削除',
                        arguments: {
                            N: str('brain')
                        }
                    },
                    {
                        opcode: 'randomize',
                        blockType: B.COMMAND,
                        text: 'NN [N] の重みをランダム化',
                        arguments: {
                            N: str('brain')
                        }
                    },
                    {
                        opcode: 'activation',
                        blockType: B.COMMAND,
                        text: 'NN [N] の第 [L] 層の活性化関数を [F] にする',
                        arguments: {
                            N: str('brain'),
                            L: num(1),
                            F: {
                                type: A.STRING,
                                menu: 'activations'
                            }
                        }
                    },
                    {
                        opcode: 'optimizer',
                        blockType: B.COMMAND,
                        text: 'NN [N] の最適化アルゴリズムを [O] にする',
                        arguments: {
                            N: str('brain'),
                            O: {
                                type: A.STRING,
                                menu: 'optimizers'
                            }
                        }
                    },

                    '---',

                    {
                        opcode: 'predict',
                        blockType: B.REPORTER,
                        text: 'NN [N] に [X] を入力した結果',
                        arguments: {
                            N: str('brain'),
                            X: str('[1,0]')
                        },
                        disableMonitor: true
                    },
                    {
                        opcode: 'predictIndex',
                        blockType: B.REPORTER,
                        text: 'NN [N] に [X] を入力した結果の第 [I] 要素',
                        arguments: {
                            N: str('brain'),
                            X: str('[1,0]'),
                            I: num(1)
                        },
                        disableMonitor: true
                    },
                    {
                        opcode: 'argmax',
                        blockType: B.REPORTER,
                        text: 'NN [N] に [X] を入力した結果の最大値の位置',
                        arguments: {
                            N: str('brain'),
                            X: str('[1,0]')
                        }
                    },

                    '---',

                    {
                        opcode: 'trainOne',
                        blockType: B.COMMAND,
                        text: 'NN [N] を入力 [X] 正解 [Y] 学習率 [LR] で学習',
                        arguments: {
                            N: str('brain'),
                            X: str('[1,0]'),
                            Y: str('[1]'),
                            LR: num(0.01)
                        }
                    },
                    {
                        opcode: 'trainDataset',
                        blockType: B.COMMAND,
                        text: 'NN [N] をデータセット [D] で [E] エポック 学習率 [LR]',
                        arguments: {
                            N: str('brain'),
                            D: {
                                type: A.STRING,
                                menu: 'datasets'
                            },
                            E: num(1000),
                            LR: num(0.01)
                        }
                    },
                    {
                        opcode: 'trainCustom',
                        blockType: B.COMMAND,
                        text: 'NN [N] をデータ [D] で [E] エポック 学習率 [LR]',
                        arguments: {
                            N: str('brain'),
                            D: str(
                                '[[[0,0],[0]],[[1,0],[1]]]'
                            ),
                            E: num(1000),
                            LR: num(0.01)
                        }
                    },
                    {
                        opcode: 'stopTraining',
                        blockType: B.COMMAND,
                        text: 'NN [N] の学習を停止',
                        arguments: {
                            N: str('brain')
                        }
                    },
                    {
                        opcode: 'isTraining',
                        blockType: B.BOOLEAN,
                        text: 'NN [N] は学習中？',
                        arguments: {
                            N: str('brain')
                        }
                    },

                    '---',

                    {
                        opcode: 'loss',
                        blockType: B.REPORTER,
                        text: 'NN [N] の最後の Loss',
                        arguments: {
                            N: str('brain')
                        }
                    },
                    {
                        opcode: 'datasetLoss',
                        blockType: B.REPORTER,
                        text: 'NN [N] のデータセット [D] に対する Loss',
                        arguments: {
                            N: str('brain'),
                            D: {
                                type: A.STRING,
                                menu: 'datasets'
                            }
                        }
                    },
                    {
                        opcode: 'history',
                        blockType: B.REPORTER,
                        text: 'NN [N] の Loss 履歴',
                        arguments: {
                            N: str('brain')
                        },
                        disableMonitor: true
                    },
                    {
                        opcode: 'steps',
                        blockType: B.REPORTER,
                        text: 'NN [N] の学習ステップ数',
                        arguments: {
                            N: str('brain')
                        }
                    },
                    {
                        opcode: 'params',
                        blockType: B.REPORTER,
                        text: 'NN [N] のパラメーター数',
                        arguments: {
                            N: str('brain')
                        }
                    },
                    {
                        opcode: 'structure',
                        blockType: B.REPORTER,
                        text: 'NN [N] の構造',
                        arguments: {
                            N: str('brain')
                        }
                    },

                    '---',

                    {
                        opcode: 'weights',
                        blockType: B.REPORTER,
                        text: 'NN [N] の第 [L] 層の重み',
                        arguments: {
                            N: str('brain'),
                            L: num(1)
                        }
                    },
                    {
                        opcode: 'biases',
                        blockType: B.REPORTER,
                        text: 'NN [N] の第 [L] 層のバイアス',
                        arguments: {
                            N: str('brain'),
                            L: num(1)
                        }
                    },
                    {
                        opcode: 'neuronOutputs',
                        blockType: B.REPORTER,
                        text: 'NN [N] の第 [L] 層のニューロン出力',
                        arguments: {
                            N: str('brain'),
                            L: num(1)
                        }
                    },
                    {
                        opcode: 'getWeight',
                        blockType: B.REPORTER,
                        text: 'NN [N] 第 [L] 層 ニューロン [J] 入力 [I] の重み',
                        arguments: {
                            N: str('brain'),
                            L: num(1),
                            J: num(1),
                            I: num(1)
                        }
                    },
                    {
                        opcode: 'setWeight',
                        blockType: B.COMMAND,
                        text: 'NN [N] 第 [L] 層 ニューロン [J] 入力 [I] の重みを [V] にする',
                        arguments: {
                            N: str('brain'),
                            L: num(1),
                            J: num(1),
                            I: num(1),
                            V: num(0.5)
                        }
                    },
                    {
                        opcode: 'setBias',
                        blockType: B.COMMAND,
                        text: 'NN [N] 第 [L] 層 ニューロン [J] のバイアスを [V] にする',
                        arguments: {
                            N: str('brain'),
                            L: num(1),
                            J: num(1),
                            V: num(0)
                        }
                    },

                    '---',

                    {
                        opcode: 'exportNetwork',
                        blockType: B.REPORTER,
                        text: 'NN [N] を JSON に変換',
                        arguments: {
                            N: str('brain')
                        },
                        disableMonitor: true
                    },
                    {
                        opcode: 'importNetwork',
                        blockType: B.COMMAND,
                        text: 'NN [N] を JSON [D] から復元',
                        arguments: {
                            N: str('brain'),
                            D: str('{}')
                        }
                    },
                    {
                        opcode: 'listNetworks',
                        blockType: B.REPORTER,
                        text: 'ニューラルネットワーク一覧'
                    },
                    {
                        opcode: 'exists',
                        blockType: B.BOOLEAN,
                        text: 'NN [N] は存在する？',
                        arguments: {
                            N: str('brain')
                        }
                    },
                    {
                        opcode: 'lastError',
                        blockType: B.REPORTER,
                        text: '最後のエラー'
                    }
                ],

                menus: {
                    activations: {
                        acceptReporters: true,
                        items: Object.keys(activations)
                    },
                    optimizers: {
                        acceptReporters: true,
                        items: ['adam', 'sgd']
                    },
                    datasets: {
                        acceptReporters: true,
                        items: Object.keys(datasets)
                    }
                }
            };
        }

        guard(fn, fallback = '') {
            try {
                this.error = '';
                return fn();
            } catch (e) {
                this.error = String(e.message || e);
                return fallback;
            }
        }

        get(name) {
            name = String(name);

            if (!networks.has(name)) {
                throw Error(
                    'NNが存在しません: ' + name
                );
            }

            return networks.get(name);
        }

        idle(name) {
            if (this.running.has(String(name))) {
                throw Error('学習中は変更できません');
            }
        }

        layer(nn, index) {
            const l = nn.layers[
                Math.floor(Number(index)) - 1
            ];

            if (!l) {
                throw Error('層番号が無効');
            }

            return l;
        }

        create({N, S}) {
            return this.guard(() => {
                this.idle(N);

                networks.set(
                    String(N),
                    new NeuralNetwork(parse(S))
                );
            });
        }

        deleteNetwork({N}) {
            return this.guard(() => {
                this.idle(N);
                networks.delete(String(N));
            });
        }

        randomize({N}) {
            return this.guard(() => {
                this.idle(N);
                this.get(N).randomize();
            });
        }

        activation({N, L, F}) {
            return this.guard(() => {
                this.idle(N);

                const nn = this.get(N);

                if (!Object.hasOwn(activations, F)) {
                    throw Error('不明な活性化関数');
                }

                this.layer(nn, L).activation = F;
                nn.resetOptimizer();
            });
        }

        optimizer({N, O}) {
            return this.guard(() => {
                this.idle(N);

                if (O !== 'adam' && O !== 'sgd') {
                    throw Error('不明なOptimizer');
                }

                const nn = this.get(N);

                nn.optimizer = O;
                nn.resetOptimizer();
            });
        }

        predict({N, X}) {
            return this.guard(() =>
                JSON.stringify(
                    this.get(N).predict(parse(X))
                )
            );
        }

        predictIndex({N, X, I}) {
            return this.guard(() =>
                this.get(N).predict(parse(X))[
                    Math.floor(Number(I)) - 1
                ] ?? ''
            );
        }

        argmax({N, X}) {
            return this.guard(() => {
                const out = this.get(N)
                    .predict(parse(X));

                let best = 0;

                for (let i = 1; i < out.length; i++) {
                    if (out[i] > out[best]) {
                        best = i;
                    }
                }

                return best + 1;
            });
        }

        trainOne({N, X, Y, LR}) {
            return this.guard(() => {
                this.idle(N);

                const nn = this.get(N);

                const loss = nn.trainOne(
                    parse(X),
                    parse(Y),
                    LR
                );

                nn.recordLoss(loss);
            });
        }

        async trainLoop(name, data, epochs, lr) {
            name = String(name);

            let started = false;

            try {
                this.error = '';
                this.idle(name);

                const nn = this.get(name);

                data = nn.validateData(data);

                epochs = Math.floor(Number(epochs));
                lr = Number(lr);

                if (
                    !Number.isFinite(epochs) ||
                    epochs < 1 ||
                    epochs > 1000000
                ) {
                    throw Error(
                        'エポック数は1～1000000'
                    );
                }

                if (
                    !Number.isFinite(lr) ||
                    lr <= 0
                ) {
                    throw Error('学習率が無効');
                }

                this.cancelled.delete(name);
                this.running.add(name);
                started = true;

                const order = data.map((_, i) => i);

                let lastYield = Date.now();

                for (let e = 0; e < epochs; e++) {
                    if (this.cancelled.has(name)) break;

                    // Fisher-Yates shuffle

                    for (
                        let i = order.length - 1;
                        i > 0;
                        i--
                    ) {
                        const j = Math.floor(
                            Math.random() * (i + 1)
                        );

                        [order[i], order[j]] =
                            [order[j], order[i]];
                    }

                    let loss = 0;
                    let count = 0;

                    for (const i of order) {
                        if (
                            this.cancelled.has(name)
                        ) break;

                        const [x, y] = data[i];

                        loss += nn.trainOne(x, y, lr);
                        count++;

                        // ブラウザーを占有しない

                        if (
                            Date.now() - lastYield >= 12
                        ) {
                            await new Promise(resolve =>
                                setTimeout(resolve, 0)
                            );

                            lastYield = Date.now();
                        }
                    }

                    if (count) {
                        nn.recordLoss(loss / count);
                    }
                }
            } catch (e) {
                this.error = String(e.message || e);
            } finally {
                if (started) {
                    this.running.delete(name);
                    this.cancelled.delete(name);
                }
            }
        }

        trainDataset({N, D, E, LR}) {
            const data = datasets[D];

            if (!Array.isArray(data)) {
                this.error = '不明なデータセット';
                return;
            }

            return this.trainLoop(N, data, E, LR);
        }

        trainCustom({N, D, E, LR}) {
            try {
                return this.trainLoop(
                    N, parse(D), E, LR
                );
            } catch (e) {
                this.error = String(e.message || e);
            }
        }

        stopTraining({N}) {
            if (this.running.has(String(N))) {
                this.cancelled.add(String(N));
            }
        }

        isTraining({N}) {
            return this.running.has(String(N));
        }

        loss({N}) {
            return this.guard(() =>
                this.get(N).loss
            );
        }

        datasetLoss({N, D}) {
            return this.guard(() => {
                const nn = this.get(N);

                return nn.lossOn(
                    nn.validateData(datasets[D])
                );
            });
        }

        history({N}) {
            return this.guard(() =>
                JSON.stringify(this.get(N).history)
            );
        }

        steps({N}) {
            return this.guard(() =>
                this.get(N).steps
            );
        }

        params({N}) {
            return this.guard(() =>
                parameterCount(this.get(N).sizes)
            );
        }

        structure({N}) {
            return this.guard(() =>
                JSON.stringify(this.get(N).sizes)
            );
        }

        weights({N, L}) {
            return this.guard(() =>
                JSON.stringify(
                    this.layer(
                        this.get(N), L
                    ).weights
                )
            );
        }

        biases({N, L}) {
            return this.guard(() =>
                JSON.stringify(
                    this.layer(
                        this.get(N), L
                    ).biases
                )
            );
        }

        neuronOutputs({N, L}) {
            return this.guard(() =>
                JSON.stringify(
                    this.get(N).last[
                        Math.floor(Number(L))
                    ] || []
                )
            );
        }

        getWeight({N, L, J, I}) {
            return this.guard(() => {
                const l = this.layer(this.get(N), L);

                return l.weights[
                    Math.floor(Number(J)) - 1
                ][
                    Math.floor(Number(I)) - 1
                ] ?? '';
            });
        }

        setWeight({N, L, J, I, V}) {
            return this.guard(() => {
                this.idle(N);

                const nn = this.get(N);
                const l = this.layer(nn, L);

                J = Math.floor(Number(J)) - 1;
                I = Math.floor(Number(I)) - 1;
                V = Number(V);

                if (
                    !l.weights[J] ||
                    I < 0 ||
                    I >= l.weights[J].length ||
                    !Number.isFinite(V)
                ) {
                    throw Error('無効な重み指定');
                }

                l.weights[J][I] = V;
                nn.resetOptimizer();
            });
        }

        setBias({N, L, J, V}) {
            return this.guard(() => {
                this.idle(N);

                const nn = this.get(N);
                const l = this.layer(nn, L);

                J = Math.floor(Number(J)) - 1;
                V = Number(V);

                if (
                    J < 0 ||
                    J >= l.biases.length ||
                    !Number.isFinite(V)
                ) {
                    throw Error('無効なバイアス');
                }

                l.biases[J] = V;
                nn.resetOptimizer();
            });
        }

        exportNetwork({N}) {
            return this.guard(() =>
                this.get(N).export()
            );
        }

        importNetwork({N, D}) {
            return this.guard(() => {
                this.idle(N);

                const data = parse(D);

                if (
                    data.format !==
                    'NeuralNetworkEasily-1'
                ) {
                    throw Error('無効なモデル形式');
                }

                const nn = new NeuralNetwork(
                    data.sizes
                );

                if (
                    !Array.isArray(data.layers) ||
                    data.layers.length !==
                    nn.layers.length
                ) {
                    throw Error('層の構造が不正');
                }

                nn.layers = data.layers.map((l, i) => {
                    const input = nn.sizes[i];
                    const output = nn.sizes[i + 1];

                    if (
                        !Array.isArray(l.weights) ||
                        l.weights.length !== output ||
                        !Object.hasOwn(
                            activations,
                            l.activation
                        )
                    ) {
                        throw Error('モデルデータが不正');
                    }

                    return {
                        weights: l.weights.map(row =>
                            vector(row, input)
                        ),
                        biases: vector(
                            l.biases,
                            output
                        ),
                        activation: l.activation
                    };
                });

                nn.optimizer =
                    data.optimizer === 'sgd'
                        ? 'sgd'
                        : 'adam';

                nn.steps = Number.isSafeInteger(
                    data.steps
                ) && data.steps >= 0
                    ? data.steps : 0;

                nn.loss = Number.isFinite(data.loss)
                    ? data.loss : 0;

                nn.history =
                    Array.isArray(data.history)
                        ? data.history
                            .filter(Number.isFinite)
                            .slice(-10000)
                        : [];

                nn.resetOptimizer();

                // Adamの内部状態も復元

                const restoreState = source => {
                    if (
                        !Array.isArray(source) ||
                        source.length !==
                        nn.layers.length
                    ) {
                        throw Error('Optimizer状態が不正');
                    }

                    return source.map((s, i) => {
                        const input = nn.sizes[i];
                        const output = nn.sizes[i + 1];

                        if (
                            !Array.isArray(s.w) ||
                            s.w.length !== output
                        ) {
                            throw Error('無効な状態');
                        }

                        return {
                            w: s.w.map(row =>
                                vector(row, input)
                            ),
                            b: vector(s.b, output)
                        };
                    });
                };

                if (
                    data.m &&
                    data.v &&
                    Number.isSafeInteger(data.optStep) &&
                    data.optStep >= 0
                ) {
                    nn.m = restoreState(data.m);
                    nn.v = restoreState(data.v);

                    for (const l of nn.v) {
                        if (
                            l.b.some(x => x < 0) ||
                            l.w.some(row =>
                                row.some(x => x < 0)
                            )
                        ) {
                            throw Error('Adam状態が不正');
                        }
                    }

                    nn.optStep = data.optStep;
                }

                networks.set(String(N), nn);
            });
        }

        listNetworks() {
            return JSON.stringify(
                [...networks.keys()]
            );
        }

        exists({N}) {
            return networks.has(String(N));
        }

        lastError() {
            return this.error;
        }
    }

    Scratch.extensions.register(
        new NeuralNetworkEasily()
    );

})(Scratch);
