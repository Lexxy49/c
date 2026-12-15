# CofAI Machine Learning & Flask Backend Server

This backend module provides local machine learning capabilities, model retraining, TensorFlow/Keras CNN image classification, and confusion matrix audit evaluation for the **AI-Powered Coffee Disease & Pest Detection System**.

## System Architecture & Server Ports

- **Port 3000 (Primary App & Node Web Server)**: Serves the full HTML web application, dashboards, interactive uploads, and proxies ML endpoints.
  - Access in browser: `http://localhost:3000/templates/admin.html` (or `http://localhost:3000/admin.html`)
- **Port 5000 (Flask ML & Local Training Server)**: Dedicated Python ML server for TensorFlow inference, dataset directory scanning, and model retraining.
  - Serves REST API endpoints and fallback static template routes (`http://127.0.0.1:5000/templates/admin.html` and `http://127.0.0.1:5000/admin.html` now work directly!).

## File Structure

- `app.py`: Flask REST API server exposing ML prediction, local model training, dataset structure scanning, and template fallback routes.
- `model.py`: TensorFlow/Keras Convolutional Neural Network (CNN) architecture definition (Classifying Healthy, Coffee Leaf Rust, Spider Mites, and Invalid photos).
- `train.py`: Local machine learning training script with multi-archive dataset scanner (`Datasets/archive1`, `archive2`, etc.), data augmentation, and model checkpointing.
- `evaluate.py`: Evaluation script computing confusion matrix metrics (Accuracy, Precision, Recall, F1-Score).
- `coffee_disease_model.h5`: Saved Keras HDF5 model weights after local training.
- `requirements.txt`: Python package dependencies.

## Instructions to Run Flask Server & Local Training

### 1. Install Dependencies
```bash
cd backend
pip install -r requirements.txt
```

### 2. Run Local Model Training
To train or retrain the CNN model locally on multi-archive coffee leaf datasets (`Datasets/`):
```bash
python train.py --epochs 25 --batch_size 32 --lr 0.001
```

### 3. Run Confusion Matrix Evaluation
```bash
python evaluate.py
```

### 4. Start Flask REST API Server
```bash
python app.py
```
The Flask server will launch at `http://127.0.0.1:5000`.

### REST API & Template Endpoints

- **`GET /templates/admin.html`**: Serves the System Administration & Confusion Matrix UI directly on Port 5000.
- **`GET /api/ml/status`**: Returns active model state, input shape, input classes, and dataset directory path.
- **`GET /api/ml/dataset-structure`**: Scans and returns detected dataset archives (`archive1` - `archive4`) and class breakdown.
- **`POST /api/ml/predict`**: Accepts base64 leaf image and returns predicted disease class, confidence score, and class probability distribution.
- **`POST /api/ml/train`**: Triggers model retraining pipeline with custom hyperparameter settings.
- **`GET /api/ml/evaluate`**: Returns current evaluation confusion matrix and classification metrics.
