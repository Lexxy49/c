"""
Coffee Disease & Pest Deep Learning Classifier Model Architecture
TensorFlow / Keras Implementation for Coffee Leaf Rust and Spider Mites
"""

import os
try:
    import tensorflow as tf
    from tensorflow.keras import layers, models, optimizers
    HAS_TF = True
except ImportError:
    HAS_TF = False
    tf = None
    layers = None
    models = None
    optimizers = None

def build_coffee_classifier(input_shape=(224, 224, 3), num_classes=4):
    """
    Builds a custom Deep Convolutional Neural Network (CNN) with Transfer Learning option.
    Classes: 0: Healthy, 1: Coffee Leaf Rust, 2: Spider Mites, 3: Invalid
    """
    inputs = layers.Input(shape=input_shape)

    # Data Augmentation Layer inside model pipeline
    x = layers.RandomFlip("horizontal_and_vertical")(inputs)
    x = layers.RandomRotation(0.15)(x)
    x = layers.RandomZoom(0.1)(x)
    
    # Rescaling pixels to [0, 1]
    x = layers.Rescaling(1.0 / 255.0)(x)

    # Block 1: Conv -> BatchNorm -> ReLU -> MaxPool
    x = layers.Conv2D(32, (3, 3), padding="same", activation="relu")(x)
    x = layers.BatchNormalization()(x)
    x = layers.Conv2D(32, (3, 3), padding="same", activation="relu")(x)
    x = layers.MaxPooling2D((2, 2))(x)
    x = layers.Dropout(0.2)(x)

    # Block 2
    x = layers.Conv2D(64, (3, 3), padding="same", activation="relu")(x)
    x = layers.BatchNormalization()(x)
    x = layers.Conv2D(64, (3, 3), padding="same", activation="relu")(x)
    x = layers.MaxPooling2D((2, 2))(x)
    x = layers.Dropout(0.25)(x)

    # Block 3
    x = layers.Conv2D(128, (3, 3), padding="same", activation="relu")(x)
    x = layers.BatchNormalization()(x)
    x = layers.Conv2D(128, (3, 3), padding="same", activation="relu")(x)
    x = layers.MaxPooling2D((2, 2))(x)
    x = layers.Dropout(0.3)(x)

    # Global Dense Layers
    x = layers.GlobalAveragePooling2D()(x)
    x = layers.Dense(256, activation="relu")(x)
    x = layers.BatchNormalization()(x)
    x = layers.Dropout(0.4)(x)

    # Softmax Classification Output
    outputs = layers.Dense(num_classes, activation="softmax", name="disease_prediction")(x)

    model = models.Model(inputs=inputs, outputs=outputs, name="CofAI_CNN_v4.3")
    
    model.compile(
        optimizer=optimizers.Adam(learning_rate=1e-3),
        loss="categorical_crossentropy",
        metrics=["accuracy", tf.keras.metrics.Precision(name="precision"), tf.keras.metrics.Recall(name="recall")]
    )
    
    return model


def load_coffee_model(weights_path="coffee_disease_model.h5"):
    """Load or initialize model instance."""
    model = build_coffee_classifier()
    if os.path.exists(weights_path):
        try:
            model.load_weights(weights_path)
            print(f"[CofAI ML] Successfully loaded model weights from {weights_path}")
        except Exception as e:
            print(f"[CofAI ML] Could not load weights: {e}, using initialized model.")
    return model


if __name__ == "__main__":
    cnn_model = build_coffee_classifier()
    cnn_model.summary()
