import cv2
import numpy as np

# --- Configuration ---
# Shi-Tomasi feature detection parameters
feature_params = dict(maxCorners=100, 
                      qualityLevel=0.1, 
                      minDistance=15, 
                      blockSize=7)

# Lucas-Kanade optical flow parameters
lk_params = dict(winSize=(15, 15), 
                 maxLevel=2, 
                 criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 10, 0.03))

# --- Initialization ---
cap = cv2.VideoCapture("/Users/so/Downloads/oxis.mp4")
ret, old_frame = cap.read()
old_gray = cv2.cvtColor(old_frame, cv2.COLOR_BGR2GRAY)

# Find initial points
p0 = cv2.goodFeaturesToTrack(old_gray, mask=None, **feature_params)

while cap.isOpened():
    ret, frame = cap.read()
    if not ret:
        break
    
    frame_gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

    # ---------------------------------------------------------
    # 1. CORE TRACKING (Sparse Optical Flow)
    # ---------------------------------------------------------
    # p1: new point coordinates, st: status array (1 if found, 0 if lost)
    p1, st, err = cv2.calcOpticalFlowPyrLK(old_gray, frame_gray, p0, None, **lk_params)

    # ---------------------------------------------------------
    # 2. POINT MANAGEMENT
    # ---------------------------------------------------------
    # Filter out points that the algorithm lost track of
    if p1 is not None:
        good_new = p1[st == 1]
    else:
        good_new = np.empty((0, 2))

    print(good_new)

    # If our point count drops below a threshold, we need to spawn new ones
    if len(good_new) < 50:
        
        # Create a mask to prevent detecting new features right on top of existing ones
        mask = np.full(frame_gray.shape, 255, dtype=np.uint8)
        for x, y in np.int32(good_new):
            cv2.circle(mask, (x, y), radius=15, color=0, thickness=-1)
            
        # Detect new corners only in the unmasked areas
        new_features = cv2.goodFeaturesToTrack(frame_gray, mask=mask, **feature_params)
        
        # Concatenate the arrays to merge old tracked points with new spawn points
        if new_features is not None:
            good_new = np.vstack((good_new, new_features.reshape(-1, 2)))

    # Update the previous frame and previous points for the next loop iteration
    old_gray = frame_gray.copy()
    p0 = good_new.reshape(-1, 1, 2)
    
cap.release()