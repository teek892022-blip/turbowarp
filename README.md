# LuckDuck

**Break the rules of Scratch.**

LuckDuck is an experimental TurboWarp extension that removes the traditional restrictions of Scratch's block connection and type system.

Why should a Boolean block only fit inside a hexagonal input? Why should a reporter never be connected to a stack block? Why should block shapes determine what you are allowed to create?

LuckDuck challenges these restrictions and gives you unprecedented freedom over the Scratch editor.

## Features

- Removal of traditional block type restrictions.
- Experimental connections between incompatible block shapes.
- Support for reporters, Boolean blocks, stack blocks, hat blocks, cap blocks, and C-shaped blocks.
- Multiple levels of block connection freedom.
- Forced block connections using Shift + Drag in supported modes.
- Experimental block shape manipulation.
- Direct interaction with the TurboWarp block editor.

## Modes

### Mode 1 — Typeless

Removes conventional type restrictions between reporter and Boolean blocks.

Use values wherever you want without worrying about traditional input type compatibility.

### Mode 2 — Absolute Chaos

Removes conventional restrictions between different block shapes.

Connect blocks in ways that were never intended by the original Scratch editor.

This mode is highly experimental and may produce unusual, invalid, or visually broken block structures.

### Mode 3 — Morph

Experiment with block shape conversion to make blocks fit into otherwise incompatible positions.

## What Can You Do?

- Place Boolean blocks where ordinary reporters are expected.
- Experiment with unconventional block structures.
- Explore the internal behavior of Scratch's block system.
- Create strange and previously impossible scripts.
- Discover what happens when the editor's rules no longer apply.

## Installation

1. Open [TurboWarp](https://turbowarp.org/editor).
2. Open the extension library.
3. Select **Custom Extension**.
4. Load the LuckDuck JavaScript file or paste its source code.
5. Enable **Run extension without sandbox**.
6. Load the extension.

## Warning

LuckDuck intentionally modifies the internal behavior of the block editor.

Unexpected behavior may include:

- Broken block layouts.
- Invalid block connections.
- Visual glitches.
- Incorrect script execution.
- Incompatibility with other extensions.
- Projects that cannot be opened correctly in standard Scratch.

Always back up important projects before using this extension.

LuckDuck removes editor restrictions, but it does not guarantee that every possible block arrangement has valid execution semantics.

## Screenshot

![LuckDuck Screenshot](luckduck/luckduck.png)

## Compatibility

- TurboWarp: Intended platform.
- Standard Scratch: Not supported.
- Other Scratch modifications: Not officially tested.

## Project Status

Experimental.

LuckDuck is designed for developers, curious users, and anyone interested in exploring the limits of block-based programming.

## Disclaimer

This is an unofficial TurboWarp extension and is not affiliated with the Scratch Foundation or the TurboWarp project.

---------

# HighWarp

**Functional programming meets Scratch.**

HighWarp is a powerful TurboWarp extension that introduces higher-order functions, lambda expressions, and functional programming concepts to the world of block-based programming.

Functions are no longer limited to predefined procedures. With HighWarp, functions can become values, be passed as arguments, be returned from other functions, and be combined to create entirely new functions.

## Features

- First-class functions.
- Lambda expressions.
- Higher-order functions.
- Functions as arguments.
- Functions as return values.
- Function composition.
- Partial application.
- Recursive functions.
- Closures and variable capturing.
- Custom function definitions using native Scratch blocks.
- Functional array operations.
- Error reporting.

## First-Class Functions

In traditional Scratch, custom blocks are primarily used as procedures.

HighWarp introduces functions that can be treated as values.

You can create a function, store it in a variable, pass it to another function, or return it from a function.

This opens the door to an entirely different programming paradigm within Scratch.

## Higher-Order Functions

A higher-order function is a function that accepts another function as an argument or returns a function.

For example, consider a function called `applyTwice`:

```javascript
applyTwice(f, x) = f(f(x))
```

If `square(x) = x * x`, then:

```javascript
applyTwice(square, 2) = 16
```

HighWarp allows you to express this kind of functional behavior through blocks.

## Function Composition

Combine multiple functions to create more complex functions.

```javascript
compose(f, g)(x) = f(g(x))
```

Instead of writing the same logic repeatedly, you can construct reusable functions from smaller components.

## Functional Operations

HighWarp provides common functional programming operations:

| Operation | Description |
|---|---|
| Map | Apply a function to every element. |
| Filter | Keep elements that satisfy a condition. |
| Reduce | Combine elements into a single value. |
| ForEach | Execute a function for every element. |
| Compose | Combine multiple functions. |
| Bind | Create a partially applied function. |

For example:

```javascript
map(square, [1, 2, 3, 4])
```

Expected result:

```json
[1, 4, 9, 16]
```

## Native Scratch Functions

The hat-based function system allows users to define function bodies using ordinary Scratch blocks.

Rather than being limited to a fixed set of expressions, functions can contain custom logic and interact with the Scratch runtime.

This makes HighWarp useful for both functional programming experiments and larger, modular TurboWarp projects.

## Use Cases

- Functional programming education.
- Mathematical computation.
- Advanced data processing.
- Reusable algorithms.
- Recursive algorithms.
- Modular application development.
- Custom programming languages.
- Interpreters and virtual machines.
- Experimental programming paradigms.

## Screenshots

![HighWarp Screenshot 1](highwarp/highwarp.png)

![HighWarp Screenshot 2](highwarp/highwarp_2.png)

## Installation

1. Open [TurboWarp](https://turbowarp.org/editor).
2. Open the extension library.
3. Select **Custom Extension**.
4. Load the HighWarp JavaScript file or paste its source code.
5. Enable **Run extension without sandbox** when using the hat-based function system.
6. Load the extension.

## Compatibility

HighWarp is designed for TurboWarp.

Features that interact directly with the Scratch virtual machine may depend on the TurboWarp version and runtime configuration.

Standard Scratch is not supported.

## Limitations

- Deep recursion may consume significant memory.
- Complex function calls may introduce execution overhead.
- Runtime-based functions may behave differently depending on compiler settings.
- Serialized functions from different versions may not be interchangeable.

## Project Goals

HighWarp aims to demonstrate that block-based programming does not need to be limited to traditional procedural programming.

Concepts commonly associated with JavaScript, Lisp, Haskell, and other functional programming languages can also exist in a visual programming environment.

## Disclaimer

This is an unofficial TurboWarp extension and is not affiliated with the Scratch Foundation or the TurboWarp project.

---

**Everything can be a function. Even the function that creates your functions.**

---------

---

# NeuralNetworkEasily

**Build real neural networks. With blocks.**

NeuralNetworkEasily is a TurboWarp extension that makes neural network creation, training, and inference accessible through visual programming.

Create artificial neural networks, configure their architecture, train them with your own data, and use their predictions directly inside your TurboWarp projects.

No external AI APIs, Python environment, or machine learning framework required.

## Features

- Create multiple independent neural networks.
- Fully connected multilayer perceptrons (MLPs).
- Custom network architectures.
- Configurable hidden layers.
- Multiple activation functions.
- Forward propagation.
- Backpropagation.
- Mean squared error loss.
- SGD and Adam optimizers.
- Configurable learning rates.
- Training with custom datasets.
- Real-time predictions.
- Training loss monitoring.
- Training history.
- Direct weight and bias manipulation.
- Network parameter randomization.
- JSON model export and import.
- Local computation without external AI services.

## How It Works

NeuralNetworkEasily implements artificial neural networks directly in JavaScript.

Each neural network consists of layers of interconnected neurons. Every connection has a trainable weight, and each neuron applies an activation function to its weighted inputs.

During training, the network compares its predictions with the expected outputs and adjusts its internal parameters through backpropagation.

All of this can be controlled using ordinary TurboWarp blocks.

## Getting Started

### 1. Create a Neural Network

Define the architecture of your network.

For example:

```json
[2, 8, 8, 1]
```

This architecture contains:

- 2 input neurons.
- 8 neurons in the first hidden layer.
- 8 neurons in the second hidden layer.
- 1 output neuron.

### 2. Prepare Training Data

Provide input values and their expected outputs.

For example, a dataset representing the XOR logic operation:

| Input A | Input B | Expected Output |
|---|---|---|
| 0 | 0 | 0 |
| 0 | 1 | 1 |
| 1 | 0 | 1 |
| 1 | 1 | 0 |

### 3. Train the Network

Configure the learning rate, optimizer, and number of training iterations.

The network will gradually adjust its weights and biases to reduce prediction error.

Monitor the loss to observe the training process.

### 4. Make Predictions

Provide new input values to the trained network.

For example:

```json
[1, 0]
```

A successfully trained XOR network should produce a value close to:

```json
[1]
```

### 5. Save Your Model

Export the network as JSON.

The exported model can be imported again for future inference or additional training, without starting from random weights.

## Example Projects

### AI Racing

Create an artificial driver that receives environmental information as inputs and produces steering decisions as outputs.

Train the network to improve its driving behavior and reduce collisions.

### Game AI

Create intelligent enemies, NPCs, or autonomous agents that make decisions based on their environment.

### Chatbots

Experiment with tokenizers, numerical text representations, and neural-network-based response prediction.

### Pattern Recognition

Train a neural network to classify numerical patterns, symbols, or other encoded information.

### Mathematical Function Approximation

Teach a neural network to approximate mathematical functions using example input and output values.

### Machine Learning Experiments

Visualize neural network behavior, compare optimizers, investigate learning rates, and experiment with different architectures.

## Supported Training Methods

| Method | Supported |
|---|---|
| Forward propagation | Yes |
| Backpropagation | Yes |
| Supervised learning | Yes |
| Stochastic gradient descent | Yes |
| Adam optimization | Yes |
| Mean squared error | Yes |
| Model serialization | Yes |
| GPU acceleration | No |
| External AI API required | No |

## Why NeuralNetworkEasily?

Most machine learning tools require programming experience, external libraries, or dedicated development environments.

NeuralNetworkEasily brings the fundamental components of neural networks directly into TurboWarp.

Unlike extensions that simply send requests to external AI services, NeuralNetworkEasily allows users to work with the neural network itself.

You control the architecture, training data, weights, biases, and learning process.

## Screenshot

![NeuralNetworkEasily Screenshot](neuralnetworkeasily/image.png)

## Installation

1. Open [TurboWarp](https://turbowarp.org/editor).
2. Open the extension library.
3. Select **Custom Extension**.
4. Load the NeuralNetworkEasily JavaScript file or paste its source code.
5. Running the extension without sandbox is recommended.
6. Load the extension.

## Technical Details

- Language: JavaScript.
- Network type: Fully connected multilayer perceptron.
- Training algorithm: Backpropagation.
- Optimizers: SGD and Adam.
- Computation: Local CPU.
- Maximum supported layers: 64.
- Maximum layer width: 4096 neurons.
- Maximum total parameters: 2,000,000.
- Model storage format: JSON.

## Limitations

NeuralNetworkEasily is designed for educational, experimental, and small-scale machine learning projects.

- Large networks may reduce TurboWarp performance.
- Training speed depends on the device and network architecture.
- GPU acceleration is not currently supported.
- Training does not guarantee convergence.
- Neural networks require suitable training data.
- Advanced architectures such as Transformers and convolutional neural networks are not built-in features.
- Reinforcement learning algorithms must be implemented separately.
- Exported models should be saved separately to prevent accidental data loss.

## Privacy

Neural network computation and training are performed locally.

The extension itself does not require an account, API key, cloud service, or external AI provider.

## Project Goals

NeuralNetworkEasily aims to make artificial intelligence more accessible by allowing anyone to explore how neural networks actually work.

Instead of treating AI as a mysterious black box, users can create, inspect, modify, and train their own models.

Machine learning should not be limited to text-based programming languages.

## Disclaimer

This is an unofficial TurboWarp extension and is not affiliated with the Scratch Foundation or the TurboWarp project.

---

**Don't just use AI. Build it.**
