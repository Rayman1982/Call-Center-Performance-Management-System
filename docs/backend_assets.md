# Backend Assets for Break Schedule Engine

## 1. SQL Design (Break Schedules)

```sql
-- Agents Table
CREATE TABLE agents (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(255) NOT NULL,
    cisco_username VARCHAR(100) UNIQUE,
    team VARCHAR(100)
);

-- Schedules Table
CREATE TABLE break_schedules (
    id INT PRIMARY KEY AUTO_INCREMENT,
    agent_id INT,
    schedule_date DATE NOT NULL,
    shift_name VARCHAR(100),
    status ENUM('Available', 'OFF', 'AL') DEFAULT 'Available',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    updated_by INT,
    FOREIGN KEY (agent_id) REFERENCES agents(id)
);

-- Schedule Slots Table (15-min intervals)
CREATE TABLE schedule_slots (
    id INT PRIMARY KEY AUTO_INCREMENT,
    schedule_id INT,
    time_slot TIME NOT NULL, -- e.g., '08:15:00'
    slot_value VARCHAR(50), -- 'Break', 'Available', etc.
    FOREIGN KEY (schedule_id) REFERENCES break_schedules(id),
    UNIQUE KEY unique_slot (schedule_id, time_slot)
);

-- Audit Log
CREATE TABLE audit_log (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT,
    action_type ENUM('INSERT', 'UPDATE', 'DELETE'),
    table_name VARCHAR(100),
    record_id INT,
    old_value TEXT,
    new_value TEXT,
    ip_address VARCHAR(45),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

## 2. PHP Script (CSV Upload Processor)

```php
<?php
// process_upload.php

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_FILES['schedule_file'])) {
    $file = $_FILES['schedule_file']['tmp_name'];
    $handle = fopen($file, "r");
    
    // Skip headers (Row 0 and 1)
    fgetcsv($handle, 1000, ";");
    fgetcsv($handle, 1000, ";");
    
    $db = new PDO("mysql:host=localhost;dbname=golden_touch", "user", "pass");
    
    while (($data = fgetcsv($handle, 1000, ";")) !== FALSE) {
        $date = date('Y-m-d', strtotime($data[0]));
        $agentName = $data[1];
        $shift = $data[2];
        $status = $data[3];
        
        if (empty($agentName)) continue;
        
        // 1. Find or Create Agent
        $stmt = $db->prepare("SELECT id FROM agents WHERE name = ?");
        $stmt->execute([$agentName]);
        $agent = $stmt->fetch();
        $agentId = $agent ? $agent['id'] : null;
        
        if (!$agentId) {
            $stmt = $db->prepare("INSERT INTO agents (name) VALUES (?)");
            $stmt->execute([$agentName]);
            $agentId = $db->lastInsertId();
        }
        
        // 2. Insert/Update Schedule
        $stmt = $db->prepare("INSERT INTO break_schedules (agent_id, schedule_date, shift_name, status) 
                             VALUES (?, ?, ?, ?) 
                             ON DUPLICATE KEY UPDATE shift_name = VALUES(shift_name), status = VALUES(status)");
        $stmt->execute([$agentId, $date, $shift, $status]);
        $scheduleId = $db->lastInsertId();
        
        // 3. Process Slots (Starting from index 4)
        // This is a simplified sequential mapping
        $time = new DateTime('00:00');
        for ($i = 4; $i < count($data); $i++) {
            $slotTime = $time->format('H:i:s');
            $val = $data[$i];
            
            if (!empty($val)) {
                $stmt = $db->prepare("INSERT INTO schedule_slots (schedule_id, time_slot, slot_value) 
                                     VALUES (?, ?, ?) 
                                     ON DUPLICATE KEY UPDATE slot_value = VALUES(slot_value)");
                $stmt->execute([$scheduleId, $slotTime, $val]);
            }
            $time->modify('+15 minutes');
        }
    }
    
    fclose($handle);
    echo json_encode(['status' => 'success']);
}
?>
```
